import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { AuthModule } from "./auth/auth.module";
import { CardsModule } from "./cards/cards.module";
import { CollectionModule } from "./collection/collection.module";
import { DecksModule } from "./decks/decks.module";
import { HealthModule } from "./health/health.module";
import { PrismaModule } from "./prisma/prisma.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ["../../.env", ".env"]
    }),
    PrismaModule,
    AuthModule,
    HealthModule,
    CardsModule,
    CollectionModule,
    DecksModule
  ]
})
export class AppModule {}
