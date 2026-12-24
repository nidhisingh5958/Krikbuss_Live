import { Router, type Router as ExpressRouter } from 'express';
import { getHealth, getReadiness } from './health.controller.js';

export const healthRouter: ExpressRouter = Router();

healthRouter.get('/health', getHealth);
healthRouter.get('/health/ready', getReadiness);
