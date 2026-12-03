import {
  createSaveSessionButtonController,
  type SaveButtonController
} from '../../shared/save-button-ui';

const GEMINI_SAVE_BTN_HOST_ID = 'studysync-gemini-save-btn';

export function createGeminiSaveButton(onClick: () => Promise<unknown>): SaveButtonController {
  return createSaveSessionButtonController({
    hostId: GEMINI_SAVE_BTN_HOST_ID,
    platformLabel: 'Gemini',
    onSaveClick: onClick
  });
}
