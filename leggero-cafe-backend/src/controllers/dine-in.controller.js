import {
  getDineInTableSession,
  submitDineInOrder,
} from '../services/dine-in.service.js';

export async function getDineInSession(req, res, next) {
  try {
    const data = await getDineInTableSession(req.params.tableId);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function createDineInOrder(req, res, next) {
  try {
    const data = await submitDineInOrder(req.params.tableId, req.body?.items);
    res.status(201).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}
