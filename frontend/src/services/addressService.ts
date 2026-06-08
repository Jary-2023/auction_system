import { createAddress, listAddresses } from '@/lib/api-client';
import { http } from './http';

export const addressService = {
  listAddresses: () => http.wrap(listAddresses()),
  createAddress: (payload: Parameters<typeof createAddress>[0]) => http.wrap(createAddress(payload)),
};
