import { logger } from '../../config/logger.js';

export class SimulatorScheduler {
  private timer: NodeJS.Timeout | null = null;
  private inFlight = false;
  private running = false;

  public start(intervalMs: number, tick: () => Promise<void>): void {
    if (this.running) {
      return;
    }
    this.running = true;

    const runTick = async (): Promise<void> => {
      if (!this.running || this.inFlight) {
        return;
      }
      this.inFlight = true;
      try {
        await tick();
      } catch (error) {
        logger.error(
          { err: error instanceof Error ? error.message : error },
          'Simulator tick error',
        );
      } finally {
        this.inFlight = false;
      }
    };

    this.timer = setInterval(() => {
      void runTick();
    }, intervalMs);
    this.timer.unref();
  }

  public stop(): void {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public isRunning(): boolean {
    return this.running;
  }
}
