import { Router, type IRouter } from "express";
import healthRouter from "./health";
import contentRouter from "./content";
import adminUsersRouter from "./admin-users";

const router: IRouter = Router();

router.use(healthRouter);
router.use(contentRouter);
router.use(adminUsersRouter);

export default router;
