import { APP_NAME } from '@/lib/format';

export function Brand() {
  return (
    <div className="brand">
      <img src="/icon.svg" alt="" width="24" height="24" />
      <span className="word">{APP_NAME}</span>
    </div>
  );
}
