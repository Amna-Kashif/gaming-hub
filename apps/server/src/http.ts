import { type NextFunction, type Request, type RequestHandler, type Response, Router } from 'express';

/** Express 4 router whose handlers may be async — rejections are forwarded to the error handler. */
export function asyncRouter(): Router {
  const r = Router();
  for (const m of ['get', 'post', 'patch', 'put', 'delete'] as const) {
    const orig = r[m].bind(r) as (path: string, ...h: RequestHandler[]) => Router;
    (r as any)[m] = (path: string, ...handlers: RequestHandler[]) =>
      orig(
        path,
        ...handlers.map((h) => (req: Request, res: Response, next: NextFunction) => {
          try {
            const p = h(req, res, next) as unknown;
            if (p instanceof Promise) p.catch(next);
          } catch (e) {
            next(e);
          }
        }),
      );
  }
  return r;
}
