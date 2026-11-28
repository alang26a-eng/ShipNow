export function createSystemController(service) {
  return {
    health(req, res) { res.set('Cache-Control', 'no-store').json(service.health()); },
    testLogger(req, res) { res.json(service.testLogger(req.requestId)); }
  };
}
