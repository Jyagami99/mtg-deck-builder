import { JobsOptions } from "bullmq";

export const SCRYFALL_PRINTINGS_QUEUE = "scryfall-printings";

export const SCRYFALL_PRINTINGS_JOB_OPTIONS = {
  attempts: 5,
  backoff: {
    type: "exponential",
    delay: 2000
  },
  removeOnComplete: {
    age: 86400,
    count: 1000
  },
  removeOnFail: false
} satisfies JobsOptions;
