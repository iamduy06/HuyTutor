import { catalogRepo } from './db/catalogRepo';
import { orderRepo } from './db/orderRepo';
import { userRepo } from './db/userRepo';
import { customPageRepo } from './db/customPageRepo';
import { localStore } from './db/localStore';

export { normalizeMenusForPersistence, sortMenusForRead } from './menuOrderService';
export { CustomPageValidationError } from '../types/dbTypes';
export type {
  SeedMenuItem,
  SeedMenu,
  SeedCategory,
  SeedComboRule,
  SeedProductFormat,
  SeedProduct,
  SeedOrderItem,
  SeedCustomerGroup,
  SeedOrder,
  SeedUser,
  SeedUserSession,
  SeedUserLibraryItem,
  CompactCartItem,
  SeedUserCart,
  DbState,
  CascadeDeleteProductReport,
  CustomPageBlock,
  CustomPageRecord,
} from '../types/dbTypes';

export const {
  extractRejectedReasonFromNote,
  stripRejectedTagFromNote,
  appendRejectedTagToNote,
} = localStore;

export const dbService = {
  ...catalogRepo,
  ...orderRepo,
  ...userRepo,
  ...customPageRepo,
};
