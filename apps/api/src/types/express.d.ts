// apps/api/src/types/express.d.ts
import type { User as DefaultUser } from "your-user-type-or-any-if-none";

declare global {
  namespace Express {
    interface Request {
      // adapt the shape to whatever you store on req.user
      user?: {
        id?: number;
        role?: string;
        [key: string]: any;
      } | any;
    }
  }
}
