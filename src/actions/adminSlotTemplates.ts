'use server';

import {z} from 'zod';

import {ROUTES} from '@/config/navigation';

import {defineAction, ok} from '@/lib/actions/defineAction';
import {uuidSchema} from '@/lib/validators/common';
import {slotTemplateSchema} from '@/lib/validators/slotTemplates';

import {
  createSlotTemplate,
  updateSlotTemplate,
  toggleSlotTemplateActive,
  deleteSlotTemplate
} from '@/services/slotTemplateService';

export const createSlotTemplateAction = defineAction({
  access: 'admin',
  input: slotTemplateSchema,
  run: async template => {
    await createSlotTemplate(template);
    return ok();
  },
  invalidates: [ROUTES.ADMIN.TEMPLATES]
});

export const updateSlotTemplateAction = defineAction({
  access: 'admin',
  input: z.object({templateId: uuidSchema, template: slotTemplateSchema}),
  run: async ({templateId, template}) => {
    await updateSlotTemplate(templateId, template);
    return ok();
  },
  invalidates: [ROUTES.ADMIN.TEMPLATES]
});

/** Activates an inactive template and deactivates an active one. Success data says whether it is now active. */
export const toggleSlotTemplateActiveAction = defineAction({
  access: 'admin',
  input: z.object({templateId: uuidSchema}),
  run: async ({templateId}) => ok(await toggleSlotTemplateActive(templateId)),
  invalidates: [ROUTES.ADMIN.TEMPLATES]
});

export const deleteSlotTemplateAction = defineAction({
  access: 'admin',
  input: z.object({templateId: uuidSchema}),
  run: async ({templateId}) => {
    await deleteSlotTemplate(templateId);
    return ok();
  },
  invalidates: [ROUTES.ADMIN.TEMPLATES]
});
