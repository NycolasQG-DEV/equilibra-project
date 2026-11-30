function createStorageCommitMiddleware(storage) {
  return (_req, res, next) => {
    if (!storage.supabase.isEnabled()) return next();

    const end = res.end.bind(res);
    let ending = false;

    res.end = (...args) => {
      if (ending) return res;
      ending = true;

      storage.flush().then(
        () => end(...args),
        (error) => {
          console.error('[Storage] Resposta bloqueada: gravação no Supabase falhou:', error.message);
          if (res.headersSent) {
            res.destroy(error);
            return;
          }
          res.statusCode = 503;
          res.removeHeader('Content-Length');
          res.removeHeader('ETag');
          res.removeHeader('Content-Encoding');
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Retry-After', '1');
          end(JSON.stringify({ error: 'Não foi possível confirmar a operação no banco. Tente novamente.' }));
        }
      );
      return res;
    };

    next();
  };
}

module.exports = { createStorageCommitMiddleware };
