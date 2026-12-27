import { adminCatalogController } from './admin/adminCatalogController';
import { adminMediaController } from './admin/adminMediaController';
import { adminOrdersController } from './admin/adminOrdersController';
import { adminUsersController } from './admin/adminUsersController';
import { adminConfigController } from './admin/adminConfigController';
import type { MediaUsageResolver } from '../types/dbTypes';

export type { MediaUsage, MediaUsageResolver } from '../types/dbTypes';

export function createAdminController(deps?: { mediaUsageResolver?: MediaUsageResolver }) {
  return {
    ...adminCatalogController,
    ...adminMediaController.createWithUsageResolver(deps?.mediaUsageResolver),
    ...adminOrdersController,
    ...adminUsersController,
    ...adminConfigController.createWithUsageResolver(deps?.mediaUsageResolver),
  };
}

export const adminController = createAdminController();
