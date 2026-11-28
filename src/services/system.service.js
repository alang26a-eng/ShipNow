import { LOG_LEVELS } from '../config/logger.js';

export function createSystemService(nodeEnv, log) {
  return {
    health: () => ({ status: 'ok', environment: nodeEnv, uptime: Math.floor(process.uptime()), timestamp: new Date().toISOString() }),
    testLogger(requestId) {
      const levels = ['debug', 'http', 'info', 'warning', 'error', 'fatal'];
      for (const level of levels) log.log(level, `Prueba de logger: ${level}`, { event: 'logger_test', requestId, simulated: true });
      return { status: 'ok', message: 'Prueba de logging ejecutada. fatal es simulado; no detiene el servidor.',
        levels: levels.filter(level => Object.hasOwn(LOG_LEVELS, level)), requestId };
    }
  };
}
