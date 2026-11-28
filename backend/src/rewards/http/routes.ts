import { Router } from 'express';
import { validateBody, validateQuery } from '../../shared/middleware/validate.js';
import {
  abandonRewardSchema,
  createRewardSchema,
  historyQuerySchema,
  listRewardsQuerySchema,
  markTransferSchema,
  settleRewardsSchema,
  updateRewardSchema,
} from './schemas.js';
import { listActiveRewardsWithPot, listRewardHistory } from '../queries/listRewardsWithPot.js';
import type { RewardRepository } from '../domain/RewardRepository.js';

export function createRewardsRouter(rewardRepo: RewardRepository): Router {
  const router = Router();

  router.get('/', (req, res) => {
    const { userId, today } = validateQuery(req, listRewardsQuerySchema);
    res.json(listActiveRewardsWithPot(userId, today).map(({ derived: _derived, ...reward }) => reward));
  });

  router.get('/history', (req, res) => {
    const { userId, today } = validateQuery(req, historyQuerySchema);
    res.json(listRewardHistory(userId, today));
  });

  // The one place an achievement is recorded. A POST rather than a side effect
  // of GET, so the transition is explicit and happens exactly once.
  router.post('/settle', (req, res) => {
    const { userId, today } = validateBody(req, settleRewardsSchema);
    res.json({ achieved: rewardRepo.settleAchieved(userId, today) });
  });

  router.post('/', (req, res) => {
    const input = validateBody(req, createRewardSchema);
    res.status(201).json(rewardRepo.insert(input));
  });

  router.put('/:id', (req, res) => {
    const id = Number(req.params.id);
    const { userId, today, ...patch } = validateBody(req, updateRewardSchema);
    res.json(rewardRepo.update(id, userId, patch, today));
  });

  // Records that the money for one weekly prompt was moved. The amount is not
  // part of the request: only the prompt's full amount can be marked.
  router.post('/:id/transfers', (req, res) => {
    const id = Number(req.params.id);
    const { userId, weekStart, today } = validateBody(req, markTransferSchema);
    const prompt = rewardRepo.markTransferred(id, userId, weekStart, today);
    res.status(201).json({ ...prompt, transferred: true });
  });

  router.post('/:id/abandon', (req, res) => {
    const id = Number(req.params.id);
    const { userId, today } = validateBody(req, abandonRewardSchema);
    res.json(rewardRepo.abandon(id, userId, today));
  });

  return router;
}
