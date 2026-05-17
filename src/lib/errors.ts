export class CliError extends Error {
  code: string;
  exitCode: number;
  requestId?: string;
  statusCode?: number;
  issues?: Array<{ path: string; message: string }>;

  constructor(message: string, code = "CLI_ERROR", exitCode = 1) {
    super(message);
    this.code = code;
    this.exitCode = exitCode;
  }
}
