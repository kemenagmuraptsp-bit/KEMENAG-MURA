import { createApiApp } from '../server.ts';

// Vercel invokes the Express handler directly; no app.listen() or Vite middleware.
export default createApiApp();
