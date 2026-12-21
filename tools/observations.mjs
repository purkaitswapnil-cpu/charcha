import { getJob } from "../lib/flow/store.mjs";
import {
  readObservation,
  saveObservation,
  forget,
} from "../lib/flow/observations.mjs";
const [action, id, details, styled] = process.argv.slice(2);
if (!/^flow-\d{8}-[a-f0-9]{6}$/.test(id))
  throw Error("Specify a storyboard job ID.");
const job = getJob(id);
const key = job?.observationKey;
if (!key) throw Error("No observation key for this job.");
if (action === "remove" || action === "refresh") {
  forget(key);
  console.log("Removed. Next fresh storyboard will inspect the photos.");
} else if (action === "confirm" && details && job.brief) {
  saveObservation(
    key,
    job.script.jewellery,
    {
      ...job.brief,
      details,
      styledMatch: styled === "--matched" && job.brief.styledMatch,
    },
    true,
  );
  console.log("Owner observation saved.");
} else if (action === "show") {
  console.log(
    JSON.stringify(
      {
        verified: readObservation(key),
        draftForInspection: job.brief?.details,
      },
      null,
      2,
    ),
  );
} else
  throw Error(
    'Use show, remove, refresh or confirm JOB "verified details" [--matched] after storyboard completion.',
  );
