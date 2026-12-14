import { Check, CheckCheck } from 'lucide-react';
import { cx } from '../../lib/utils';

/**
 * WhatsApp-style status ticks:
 *  single grey ✓ = sent, double grey ✓✓ = delivered, double blue ✓✓ = read.
 */
export function MessageTicks({
  status,
  className = '',
}: {
  status: 'sent' | 'delivered' | 'read';
  className?: string;
}) {
  if (status === 'sent') {
    return <Check size={15} className={cx('text-chat-tick', className)} strokeWidth={2.2} />;
  }
  return (
    <CheckCheck
      size={15}
      className={cx(status === 'read' ? 'text-chat-tickblue' : 'text-chat-tick', className)}
      strokeWidth={2.2}
    />
  );
}
