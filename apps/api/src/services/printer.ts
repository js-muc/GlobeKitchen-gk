import axios from "axios";

export type PrintJob = {
  escpos: string;
};

export interface PrinterDriver {
  print(job: PrintJob): Promise<void>;
}

/**
 * ESC/POS HTTP print agent
 */
class HttpPrintAgent implements PrinterDriver {
  async print(job: PrintJob): Promise<void> {
    console.log("[printer] sending ESC/POS to agent");

    const agentUrl =
      process.env.PRINT_AGENT_URL ||
      "http://print-agent:9101/print";


    await axios.post(agentUrl, {
      escpos: job.escpos,
    });
  }
}

export function getPrinterFromEnv(): PrinterDriver {
  return new HttpPrintAgent();
}
