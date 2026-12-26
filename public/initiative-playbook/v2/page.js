// Initiative Playbook v2. This file only joins the parts together.
// View only: nothing is saved in the browser, no HTML is built from strings,
// and every word from the sample file goes onto the page as text.
import { loadSample, showFailure } from './ui/load-sample.js';
import { applyFeatures, loadFeatures } from './ui/features-view.js';
import { startLevels } from './ui/level-view.js';
import { showIntro } from './ui/intro-view.js';
import { showLinks } from './ui/links-view.js';

async function main() {
  let model;
  let features;
  try {
    [features, model] = await Promise.all([loadFeatures(), loadSample()]);
    applyFeatures(features);
  } catch (error) {
    showFailure(error);
    return;
  }
  startLevels(model, features);
}

// The words above the frame and the links do not wait for the sample run and do not depend on it: they show when their files are good.
showIntro();
showLinks();

main();
