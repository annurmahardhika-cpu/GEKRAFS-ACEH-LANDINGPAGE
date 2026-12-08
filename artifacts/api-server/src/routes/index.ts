import { Router, type IRouter } from "express";
import healthRouter from "./health";
import contentRouter from "./content";
import adminUsersRouter from "./admin-users";
import storageRouter from "./storage";
import mediaRouter from "./media";
import leadershipRouter from "./leadership";

const router: IRouter = Router();

router.use(healthRouter);
router.use(contentRouter);
router.use(adminUsersRouter);
router.use(storageRouter);
router.use(mediaRouter);
router.use(leadershipRouter);

export default router;
