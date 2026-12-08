/** An error the model can fix by changing its call. Tools return it as an `isError` result. */
export class KobayashiError extends Error {
  override name = "KobayashiError";
}
