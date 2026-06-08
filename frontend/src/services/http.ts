export interface ApiResponse<T> {
  data: T;
  message: string;
  success: boolean;
}

export const http = {
  async wrap<T>(promise: Promise<T>): Promise<ApiResponse<T>> {
    const data = await promise;
    return { data, message: 'ok', success: true };
  },
};
