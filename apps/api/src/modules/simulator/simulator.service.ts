import crypto from 'node:crypto';
import os from 'node:os';
import { prisma } from '../../infrastructure/prisma.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { executeSimulationStep, type SimulationStepResult } from './simulator.engine.js';
import { SimulatorScheduler } from './simulator.scheduler.js';
import type { SimulationProfile, SimulatorStatus } from './simulator.types.js';

const LOCK_LEASE_MS = 15_000;

export class SimulatorService {
  private readonly ownerId = `${os.hostname()}-${process.pid}-${crypto.randomUUID().slice(0, 8)}`;
  private readonly schedulers = new Map<string, SimulatorScheduler>();
  private readonly heldLocks = new Set<string>();
  private ballsGenerated = 0;
  private generationFailures = 0;
  private lastBallAt: string | null = null;

  /**
   * Acquires or renews a DB-backed distributed lease lock so only ONE simulator
   * instance controls a given match across multiple API replicas.
   */
  public async acquireLock(matchId: string): Promise<boolean> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + LOCK_LEASE_MS);

    try {
      const existing = await prisma.simulatorLock.findUnique({ where: { matchId } });

      if (!existing) {
        await prisma.simulatorLock.create({
          data: {
            matchId,
            ownerId: this.ownerId,
            leaseExpiresAt: expiresAt,
            heartbeatAt: now,
          },
        });
        this.heldLocks.add(matchId);
        return true;
      }

      if (existing.ownerId === this.ownerId || existing.leaseExpiresAt.getTime() <= now.getTime()) {
        const updated = await prisma.simulatorLock.updateMany({
          where: {
            matchId,
            OR: [{ ownerId: this.ownerId }, { leaseExpiresAt: { lte: now } }],
          },
          data: {
            ownerId: this.ownerId,
            leaseExpiresAt: expiresAt,
            heartbeatAt: now,
          },
        });

        if (updated.count === 1) {
          this.heldLocks.add(matchId);
          return true;
        }
      }

      this.heldLocks.delete(matchId);
      return false;
    } catch {
      // Concurrent insert race — treat as lock held by another instance.
      this.heldLocks.delete(matchId);
      return false;
    }
  }

  public async releaseLock(matchId: string): Promise<void> {
    try {
      await prisma.simulatorLock.deleteMany({
        where: { matchId, ownerId: this.ownerId },
      });
    } catch (error) {
      logger.warn(
        { err: error instanceof Error ? error.message : error, matchId },
        'Failed to release simulator lock cleanly',
      );
    } finally {
      this.heldLocks.delete(matchId);
    }
  }

  public async start(
    matchId: string,
    options: { intervalMs?: number; profile?: SimulationProfile } = {},
  ): Promise<SimulatorStatus> {
    const intervalMs = options.intervalMs ?? env.SIMULATOR_INTERVAL_MS;
    const profile = options.profile ?? env.SIMULATOR_PROFILE;

    const existing = this.schedulers.get(matchId);
    if (existing?.isRunning()) {
      return this.getStatus(matchId, intervalMs, profile);
    }

    const acquired = await this.acquireLock(matchId);
    if (!acquired) {
      logger.info(
        { matchId, ownerId: this.ownerId },
        'Simulator lock held by another instance; skipping start',
      );
      return this.getStatus(matchId, intervalMs, profile);
    }

    const scheduler = new SimulatorScheduler();
    this.schedulers.set(matchId, scheduler);

    scheduler.start(intervalMs, async () => {
      const renewed = await this.acquireLock(matchId);
      if (!renewed) {
        logger.warn({ matchId }, 'Lost simulator lease lock; stopping local scheduler');
        scheduler.stop();
        this.schedulers.delete(matchId);
        return;
      }

      try {
        const result = await executeSimulationStep({
          matchId,
          profile,
          autoCycleOnComplete: matchId === 'demo',
        });

        if (result.transitioned) {
          logger.info(
            { matchId, cycleNumber: result.cycleNumber, transition: result.transitioned },
            'Demo simulator lifecycle transition',
          );
        } else if (result.outcome) {
          this.ballsGenerated += 1;
          this.lastBallAt = new Date().toISOString();
          logger.debug(
            {
              matchId,
              cycleNumber: result.cycleNumber,
              seq: result.seq,
              overs: result.outcome.scorecard.overs,
              score: `${result.outcome.scorecard.totalRuns}/${result.outcome.scorecard.totalWickets}`,
            },
            'Simulated ball committed',
          );
        }
      } catch (error) {
        this.generationFailures += 1;
        throw error;
      }
    });

    logger.info({ matchId, intervalMs, profile, ownerId: this.ownerId }, 'Simulator started');
    return this.getStatus(matchId, intervalMs, profile);
  }

  public async stop(matchId: string): Promise<SimulatorStatus> {
    const scheduler = this.schedulers.get(matchId);
    if (scheduler) {
      scheduler.stop();
      this.schedulers.delete(matchId);
    }

    await this.releaseLock(matchId);
    logger.info({ matchId, ownerId: this.ownerId }, 'Simulator stopped');
    return this.getStatus(matchId);
  }

  public async step(matchId: string, profile?: SimulationProfile): Promise<SimulationStepResult> {
    return executeSimulationStep({
      matchId,
      profile: profile ?? env.SIMULATOR_PROFILE,
      autoCycleOnComplete: matchId === 'demo',
    });
  }

  public isRunning(matchId: string): boolean {
    return Boolean(this.schedulers.get(matchId)?.isRunning());
  }

  public getHealthMetrics(matchId = 'demo') {
    return {
      matchId,
      running: this.isRunning(matchId),
      hasLock: this.heldLocks.has(matchId),
      ballsGenerated: this.ballsGenerated,
      generationFailures: this.generationFailures,
      lastBallAt: this.lastBallAt,
    };
  }

  public getStatus(
    matchId: string,
    intervalMs = env.SIMULATOR_INTERVAL_MS,
    profile: SimulationProfile = env.SIMULATOR_PROFILE,
  ): SimulatorStatus {
    return {
      matchId,
      running: this.isRunning(matchId),
      hasLock: this.heldLocks.has(matchId),
      intervalMs,
      profile,
      ownerId: this.ownerId,
    };
  }

  public async startDemoIfEnabled(): Promise<void> {
    const shouldEnable =
      env.SIMULATOR_ENABLED !== undefined ? env.SIMULATOR_ENABLED : env.NODE_ENV !== 'test';

    if (!shouldEnable) {
      logger.info('Demo simulator disabled via SIMULATOR_ENABLED configuration');
      return;
    }

    const demoMatch = await prisma.match.findUnique({
      where: { id: 'demo' },
      select: { id: true },
    });
    if (!demoMatch) {
      logger.warn('Demo match "demo" not found; run pnpm db:seed before starting the simulator');
      return;
    }

    await this.start('demo', {
      intervalMs: env.SIMULATOR_INTERVAL_MS,
      profile: env.SIMULATOR_PROFILE,
    });
  }

  public async shutdownAll(): Promise<void> {
    const matchIds = [...new Set([...this.schedulers.keys(), ...this.heldLocks])];
    await Promise.allSettled(matchIds.map((matchId) => this.stop(matchId)));
  }
}

export const simulatorService = new SimulatorService();
