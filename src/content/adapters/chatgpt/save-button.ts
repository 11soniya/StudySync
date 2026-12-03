import {
  createSaveSessionButtonController,
  type SaveButtonController
} from '../../shared/save-button-ui';

const CHATGPT_SAVE_BTN_HOST_ID = 'studysync-chatgpt-save-btn';

export function createChatGptSaveButton(onClick: () => Promise<unknown>): SaveButtonController {
  return createSaveSessionButtonController({
    hostId: CHATGPT_SAVE_BTN_HOST_ID,
    platformLabel: 'ChatGPT',
    onSaveClick: onClick
  });
}
