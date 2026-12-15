import app from "../src/app";

// Vercel invokes this function with (req, res). The Express app already has
// that exact signature, so it can be exported directly without app.listen().
export default app;
