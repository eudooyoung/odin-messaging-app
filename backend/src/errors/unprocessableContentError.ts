import CustomError from "./customError.js";

class UnprocessableContentError extends CustomError {
  constructor(message: string) {
    super({ message, statusCode: 422 });
  }
}

export default UnprocessableContentError;
