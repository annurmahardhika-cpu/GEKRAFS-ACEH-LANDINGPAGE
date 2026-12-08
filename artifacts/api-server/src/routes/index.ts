import { Router, type IRouter } from "express";
import healthRouter from "./health";
import contentRouter from "./content";
import adminUsersRouter from "./admin-users";
import storageRouter from "./storage";
import mediaRouter from "./media";

const router: IRouter = Router();

router.use(healthRouter);
router.use(contentRouter);
router.use(adminUsersRouter);
router.use(storageRouter);
router.use(mediaRouter);

export default router;
