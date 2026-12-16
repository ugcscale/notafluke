import raw from "../../cohorts/v0.json" with { type: "json" };
import { Cohort } from "./cohort.ts";

export const COHORT_V0: Cohort = Cohort.parse(raw);
