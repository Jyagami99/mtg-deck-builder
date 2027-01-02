import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bullmq";
import { ConfigService } from "@nestjs/config";
import {
  SCRYFALL_PRINTINGS_JOB_OPTIONS,
  SCRYFALL_PRINTINGS_QUEUE
} from "./queue.constants";

@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const redisUrl = new URL(
          config.getOrThrow<string>("REDIS_URL")
        );

        return {
          connection: {
            host: redisUrl.hostname,
            port: Number(redisUrl.port || 6379),
            username: redisUrl.username || undefined,
            password: redisUrl.password || undefined,
            db: redisUrl.pathname
              ? Number(redisUrl.pathname.slice(1))
              : 0,
            tls: redisUrl.protocol === "rediss:" ? {} : undefined
          }
        };
      }
    }),
    BullModule.registerQueue({
      name: SCRYFALL_PRINTINGS_QUEUE,
      defaultJobOptions: SCRYFALL_PRINTINGS_JOB_OPTIONS
    })
  ],
  exports: [BullModule]
})
export class QueueModule {}
