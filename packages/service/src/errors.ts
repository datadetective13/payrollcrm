/** A problem the user can fix (bad input, wrong state). Safe to show in the UI. */
export class UserError extends Error {
  constructor(message: string, readonly field?: string) {
    super(message);
    this.name = "UserError";
  }
}
