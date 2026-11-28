import { Router } from 'express';
import { validateBody, validateQuery } from '../../shared/middleware/validate.js';
import {
  createRoutineSchema,
  deleteQuerySchema,
  listQuerySchema,
  todayQuerySchema,
  updateRoutineSchema,
} from './schemas.js';
import { listRoutinesToday } from '../queries/routinesToday.js';
import type { RoutineRepository } from '../domain/RoutineRepository.js';

export function createRoutinesRouter(routineRepo: RoutineRepository): Router {
  const router = Router();

  router.get('/', (req, res) => {
    const { userId } = validateQuery(req, listQuerySchema);
    res.json(routineRepo.listByUser(userId));
  });

  router.get('/today', (req, res) => {
    const { userId, today } = validateQuery(req, todayQuerySchema);
    res.json(listRoutinesToday(userId, today));
  });

  router.post('/', (req, res) => {
    const input = validateBody(req, createRoutineSchema);
    res.status(201).json(routineRepo.insert(input));
  });

  router.put('/:id', (req, res) => {
    const { userId, ...patch } = validateBody(req, updateRoutineSchema);
    res.json(routineRepo.update(Number(req.params.id), userId, patch));
  });

  router.delete('/:id', (req, res) => {
    const { userId } = validateQuery(req, deleteQuerySchema);
    routineRepo.delete(Number(req.params.id), userId);
    res.status(204).end();
  });

  return router;
}
