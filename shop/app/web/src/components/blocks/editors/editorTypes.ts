import {
  CategoryItem,
  Product,
  UniversalBlockItem,
  UniversalPageContext,
} from '../../../types';

export interface UniversalBlockEditorProps {
  block: UniversalBlockItem;
  onUpdateConfig: (partial: any) => void;
  allProducts?: Product[];
  allCategories?: CategoryItem[];
  context?: UniversalPageContext;
}
