import { insertTestName, listTestNames } from '../services/test.service.js';

export async function createTestEntry(req, res, next) {
  try {
    const data = await insertTestName(req.body.name);
    res.status(201).json({
      success: true,
      data,
    });
  } catch (err) {
    next(err);
  }
}

export async function getTestEntries(_req, res, next) {
  try {
    const data = await listTestNames();
    res.status(200).json({
      success: true,
      data,
    });
  } catch (err) {
    next(err);
  }
}
