/** An error whose message is meant to be read by the person using the app. */
export class UserError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}
