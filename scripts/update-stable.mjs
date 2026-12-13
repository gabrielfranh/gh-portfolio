// Choose compatible stable versions; never bypass npm peer dependency checks.
import { updateStable } from './apply-stable-update.mjs';
try {
  await updateStable();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
