import CustomError from "./customError.js";

class NotImplementedError extends CustomError {
  constructor(message: string) {
    super({ message, statusCode: 501 });
  }
}

export default NotImplementedError;
