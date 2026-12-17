const crypto = require('crypto');

const jobs = new Map();
const MAX_JOB_AGE_MS = 5 * 60 * 1000;

function cleanupOldJobs() {
  const now = Date.now();
  for (const [id, job] of jobs.entries()) {
    if (job.status !== 'processing' && job.finishedAt && now - job.finishedAt > MAX_JOB_AGE_MS) {
      jobs.delete(id);
    }
  }
}

function createJob({ userId, legajoId, type, description }) {
  cleanupOldJobs();
  const id = crypto.randomBytes(8).toString('hex');
  const job = {
    id,
    userId,
    legajoId: Number(legajoId),
    type, // 'documentos' | 'correo'
    description,
    status: 'processing', // 'processing' | 'done' | 'error'
    message: null,
    data: null,
    createdAt: Date.now(),
    finishedAt: null
  };
  jobs.set(id, job);
  return job;
}

function completeJob(jobId, message, data = null) {
  const job = jobs.get(jobId);
  if (!job) return;
  job.status = 'done';
  job.message = message;
  job.data = data;
  job.finishedAt = Date.now();
}

function failJob(jobId, errorMessage) {
  const job = jobs.get(jobId);
  if (!job) return;
  job.status = 'error';
  job.message = errorMessage;
  job.finishedAt = Date.now();
}

function getJobsForUser(userId) {
  cleanupOldJobs();
  const result = [];
  for (const job of jobs.values()) {
    if (job.userId === userId) {
      result.push({
        id: job.id,
        legajoId: job.legajoId,
        type: job.type,
        description: job.description,
        status: job.status,
        message: job.message,
        data: job.data,
        createdAt: job.createdAt,
        finishedAt: job.finishedAt
      });
    }
  }
  return result.sort((a, b) => b.createdAt - a.createdAt);
}

function hasActiveDocJobForLegajo(legajoId) {
  const targetId = Number(legajoId);
  for (const job of jobs.values()) {
    if (job.legajoId === targetId && job.type === 'documentos' && job.status === 'processing') {
      return true;
    }
  }
  return false;
}

/**
 * Ejecuta una función asíncrona en segundo plano vinculada a un job.
 */
function runBackgroundJob(job, taskFn) {
  setImmediate(async () => {
    try {
      const result = await taskFn();
      if (result && typeof result === 'object' && 'message' in result) {
        completeJob(job.id, result.message, result.data || null);
      } else {
        completeJob(job.id, result || 'Tarea completada.');
      }
    } catch (err) {
      console.error(`[BackgroundJob ${job.id}]`, err);
      failJob(job.id, err?.message || 'Error en tarea en segundo plano.');
    }
  });
}

module.exports = {
  createJob,
  completeJob,
  failJob,
  getJobsForUser,
  hasActiveDocJobForLegajo,
  runBackgroundJob
};
