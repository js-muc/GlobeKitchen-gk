declare module "printer" {
  type PrintDirectOptions = {
    data: Buffer | string;
    printer?: string;
    type?: "RAW" | "TEXT";
    success?: (jobId?: number) => void;
    error?: (err: unknown) => void;
  };

  function printDirect(options: PrintDirectOptions): void;

  export default {
    printDirect,
  };
}
