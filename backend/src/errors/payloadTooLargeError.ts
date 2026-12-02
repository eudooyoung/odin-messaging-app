import CustomError from "./customError.js";

class PayloadTooLargeError extends CustomError {
  constructor() {
    super({ message: "Payload Too Large", statusCode: 413 });
  }
}

export default PayloadTooLargeError;
