import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Job } from "bullmq";
import { SCRYFALL_PRINTINGS_QUEUE } from "../../queue/queue.constants";
import {
  ScryfallPrintingsJob,
  ScryfallService
} from "../scryfall.service";

@Processor(SCRYFALL_PRINTINGS_QUEUE)
export class ScryfallPrintingsProcessor extends WorkerHost {
  constructor(private readonly scryfallService: ScryfallService) {
    super();
  }

  async process(job: Job<ScryfallPrintingsJob>): Promise<void> {
    await job.log("Printing synchronization started.");

    try {
      await this.scryfallService.syncPrintings(
        job.data.cardId,
        job.data.oracleId
      );
      await job.log("Printing synchronization completed.");
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      await job.log(`Printing synchronization failed: ${reason}`);
      throw error;
    }
  }
}
