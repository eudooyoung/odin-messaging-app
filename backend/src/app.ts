import express, { type ErrorRequestHandler } from "express";
import { env } from "@/config/env.config.js";
import BadRequestError from "@/errors/badRequestError.js";
import errorHandler from "@/errors/errorHandler.js";
import PayloadTooLargeError from "@/errors/payloadTooLargeError.js";
import { csrfOriginMiddleware } from "@/middleware/csrfOrigin.middleware.js";
import cors from "cors";
import authRouter from "@/routes/auth.routes.js";
import { createConversationRouter } from "@/routes/conversation.routes.js";
import userRouter from "@/routes/user.routes.js";
import type { MessageCreatedPublisher } from "@/types/websocket.types.js";

const noopMessageCreatedPublisher: MessageCreatedPublisher = () => undefined;

const handleJsonBodyError: ErrorRequestHandler = (error: unknown, _req, _res, next) => {
  if (error instanceof Error && "type" in error) {
    if (error.type === "entity.too.large") {
      return next(new PayloadTooLargeError());
    }
    if (error instanceof SyntaxError && error.type === "entity.parse.failed") {
      return next(new BadRequestError("Invalid JSON payload"));
    }
  }
  next(error);
};

export const createApp = ({
  publishMessageCreated = noopMessageCreatedPublisher,
}: {
  publishMessageCreated?: MessageCreatedPublisher;
} = {}) => {
  const app = express();
  const conversationRouter = createConversationRouter(publishMessageCreated);

  app
    .use(
      cors({
        origin: env.frontendOrigin,
        credentials: true,
      }),
    )
    .use(express.json())
    .use(handleJsonBodyError)
    .use(express.urlencoded({ extended: true }))
    .use(csrfOriginMiddleware)
    .use("/auth", authRouter)
    .use("/conversations", conversationRouter)
    .use("/users", userRouter)

    .use(errorHandler);

  return app;
};
