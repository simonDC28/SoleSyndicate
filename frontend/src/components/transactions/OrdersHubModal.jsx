import { useCallback, useEffect, useState } from 'react';
import { backdropClose } from '../backdropClose';
import {
  DEFAULT_BUYER,
  DEFAULT_SELLER,
  confirmPayment,
  fetchOrders,
  fetchSellerWallet,
  readCachedOrders,
  formatPHP,
  transitionOrder,
} from '../../services/transactionService';
import './transactions.css';

const STATUS_META = {
  UNPAID: { label: 'To Pay', cls: 'warn' },
  AWAITING_SHIPMENT: { label: 'To Ship', cls: 'info' },
  AWAITING_COLLECTION: { label: 'Ready for Pickup', cls: 'info' },
  IN_TRANSIT: { label: 'In Transit', cls: 'transit' },
  DELIVERED: { label: 'Delivered', cls: 'ok' },
  COMPLETED: { label: 'Completed', cls: 'ok' },
  CANCELLED: { label: 'Cancelled', cls: 'bad' },
  RETURN_REQUESTED: { label: 'Return Requested', cls: 'warn' },
  REFUNDED: { label: 'Refunded', cls: 'bad' },
  PENDING_SELLER: { label: 'Waiting for Seller', cls: 'warn' },
};

// "Dec 6, 2026, 10:29 AM"
function formatOrderTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

// The dated steps shown under an order: when it was delivered, received, cancelled...
function buildOrderTimeline(order, role, times) {
  const t = times || {};
  const lines = [];
  if (t.delivered) lines.push(['Delivered', t.delivered]);
  if (t.received) lines.push([role === 'SELLER' ? 'Buyer received' : 'Received', t.received]);

  // When it was cancelled: the chat answer that cancelled it, else the order list's own log.
  if (order.status === 'CANCELLED') {
    const chatTimes = [t.notreceived, t.notdelivered, t.cancelled].filter(Boolean).sort();
    const log = (order.order_status_logs || []).find((l) => l.to_status === 'CANCELLED');
    const cancelledAt =
      chatTimes[chatTimes.length - 1] || log?.created_at || order.updated_at || '';
    if (cancelledAt) lines.push(['Cancelled', cancelledAt]);
  }
  return lines;
}

// Orders the member removed from their own list. This only tidies what they see;
// it never cancels or deletes the order itself.
const orderKey = (o) => String(o.order_number || o.id);
const FINISHED_STATUSES = ['COMPLETED', 'CANCELLED', 'REFUNDED'];

function hiddenStoreKey(userId, role) {
  return `solesyndicate_hidden_orders:${userId || 'guest'}:${role}`;
}
function readHidden(userId, role) {
  try {
    const raw = JSON.parse(localStorage.getItem(hiddenStoreKey(userId, role)) || '[]');
    return new Set(Array.isArray(raw) ? raw : []);
  } catch {
    return new Set();
  }
}

export default function OrdersHubModal({
  initialTab = 'BUYER',
  userId,
  orderDecisions = {},
  chatOrders = [],
  onChatOrderDelivery,
  deliveryStates = {},
  deliveryTimes = {},
  onOrderReceipt,
  onOrderCancelled,
  onClose,
  embedded = false, // true = drawn inside the Profile instead of its own pop-up
}) {
  const [role, setRole] = useState(initialTab);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [orders, setOrders] = useState([]);
  const [walletData, setWalletData] = useState(null);
  const [expandedId, setExpandedId] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [hidden, setHidden] = useState(() => readHidden(userId, initialTab));
  const [confirmRemoveKey, setConfirmRemoveKey] = useState(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  // Each view (My Orders / Seller Center) keeps its own removed list.
  useEffect(() => {
    setHidden(readHidden(userId, role));
    setConfirmRemoveKey(null);
    setConfirmClearAll(false);
  }, [userId, role]);

  const hideOrders = (keys) => {
    setHidden((prev) => {
      const next = new Set(prev);
      keys.forEach((k) => next.add(k));
      try {
        localStorage.setItem(hiddenStoreKey(userId, role), JSON.stringify([...next]));
      } catch {
        /* storage blocked or full: the list is still cleared for this visit */
      }
      return next;
    });
    setConfirmRemoveKey(null);
    setConfirmClearAll(false);
  };

  const loadData = useCallback(async () => {
    setErrorMsg('');
    try {
      // Your own account first; the old shared test id is kept so earlier orders still show.
      const legacyId = role === 'SELLER' ? DEFAULT_SELLER.id : DEFAULT_BUYER.id;
      const ids = [userId, legacyId].filter(Boolean);
      let list = [];
      let fetchErr = null;
      try {
        list = await fetchOrders({ role, userId: ids });
      } catch (err) {
        fetchErr = err;
      }
      if (role === 'BUYER') {
        // Add orders placed in this browser that the server list did not return.
        const have = new Set(list.map((o) => String(o.id)));
        const local = readCachedOrders(ids).filter((o) => !have.has(String(o.id)));
        list = [...list, ...local].sort(
          (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
        );
      }
      if (fetchErr && list.length === 0) throw fetchErr;
      setOrders(list);
      if (role === 'SELLER') {
        let w = await fetchSellerWallet(userId || DEFAULT_SELLER.id);
        if (userId && (w.ledger || []).length === 0) {
          w = await fetchSellerWallet(DEFAULT_SELLER.id);
        }
        setWalletData(w);
      }
    } catch (err) {
      setErrorMsg(err.message);
    }
  }, [role, userId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const runAction = async (orderId, fn) => {
    setBusyId(orderId);
    setErrorMsg('');
    try {
      await fn();
      await loadData();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setBusyId(null);
    }
  };

  // The seller's Accept / Cancel in the chat decides where an order sits:
  //  - not answered yet  -> only under "All" (Waiting for Seller)
  //  - accepted          -> "All" and "To Ship"
  //  - cancelled         -> "All" and "Cancel / Refund"
  // Orders with no chat message (older ones) keep their normal status.
  const withDecision = (o) => {
    const decision = orderDecisions[o.order_number];
    if (decision === 'cancelled' && !['COMPLETED', 'REFUNDED'].includes(o.status)) {
      return { ...o, status: 'CANCELLED' };
    }
    if (
      decision === 'pending' &&
      ['AWAITING_SHIPMENT', 'AWAITING_COLLECTION'].includes(o.status)
    ) {
      return { ...o, status: 'PENDING_SELLER' };
    }
    return o;
  };
  // The seller's Delivered / Not Delivered and the buyer's Received /
  // Not Received (all sent through the chat) move an order along.
  //  - Received      -> Completed (buyer: "Received" tab)
  //  - Not Received  -> Cancelled ("Cancel / Refund" tab, for buyer and seller)
  const withDelivery = (o) => {
    const state = deliveryStates[o.order_number];
    if (!state || o.status === 'REFUNDED') return o;
    if (state === 'notdelivered') {
      return { ...o, status: 'CANCELLED', cancelReason: 'Seller reported: not delivered' };
    }
    if (state === 'delivered') {
      return {
        ...o,
        status: role === 'SELLER' ? 'COMPLETED' : 'DELIVERED',
      };
    }
    if (state === 'received') return { ...o, status: 'COMPLETED' };
    // The buyer says it never arrived: the order is cancelled and sits under Cancel / Refund.
    if (state === 'notreceived') {
      return { ...o, status: 'CANCELLED', cancelReason: 'Buyer reported: not received' };
    }
    return o;
  };
  // Seller Center: once the seller accepted the order in chat (or an older
  // order has no chat answer to wait for) and it is not delivered yet, it is
  // "Delivering".
  const withSellerStage = (o) => {
    if (role !== 'SELLER') return o;
    // Seller Center has no "Delivered" step: a delivered order is Completed.
    if (o.status === 'DELIVERED') return { ...o, status: 'COMPLETED' };
    const decision = orderDecisions[o.order_number];
    if (
      decision !== 'pending' &&
      decision !== 'cancelled' &&
      ['AWAITING_SHIPMENT', 'AWAITING_COLLECTION', 'IN_TRANSIT'].includes(o.status)
    ) {
      return { ...o, sellerStage: 'DELIVERING' };
    }
    return o;
  };
  // Seller Center also lists the orders buyers announced in the chat, so an
  // accepted order shows up here even when the order list from the server
  // does not include it.
  const serverNumbers = new Set(orders.map((o) => o.order_number));
  const chatExtra =
    role === 'SELLER'
      ? chatOrders
          .filter((c) => !serverNumbers.has(c.order_number))
          .map((c) => ({
            id: `chat-${c.order_number}`,
            fromChat: true,
            threadKey: c.threadKey,
            order_number: c.order_number,
            status: 'AWAITING_SHIPMENT',
            payment_method: 'COD',
            payment_status: 'PENDING',
            item_snapshot: { title: c.title, image: c.image },
            shoe_size: c.size,
            quantity: c.quantity,
            grand_total: c.total,
            seller_net_payout: Math.round(c.total * 0.95 * 100) / 100,
            created_at: c.created_at,
            order_status_logs: [],
          }))
      : [];
  const shownOrders = [...orders, ...chatExtra]
    .filter((o) => !hidden.has(orderKey(o)))
    .sort((x, y) => new Date(y.created_at || 0) - new Date(x.created_at || 0))
    .map(withDelivery)
    .map(withDecision)
    .map(withSellerStage)
    .map((o) => ({
      ...o,
      timeline: buildOrderTimeline(o, role, deliveryTimes[o.order_number]),
    }));

  const matchesFilter = (o, filter) => {
    if (filter === 'ALL') return true;
    if (filter === 'DELIVERING') return o.sellerStage === 'DELIVERING';
    if (role === 'BUYER') {
      // My Orders has no To Pay / In Transit / Delivered tabs: those orders
      // wait under "To Ship", and delivered ones sit under "Received".
      if (filter === 'AWAITING_SHIPMENT') {
        return ['UNPAID', 'AWAITING_SHIPMENT', 'AWAITING_COLLECTION', 'IN_TRANSIT'].includes(o.status);
      }
      if (filter === 'COMPLETED') return ['DELIVERED', 'COMPLETED'].includes(o.status);
    }
    if (filter === 'ACTIVE') return ['PENDING_SELLER', 'UNPAID', 'AWAITING_SHIPMENT', 'AWAITING_COLLECTION', 'IN_TRANSIT', 'DELIVERED'].includes(o.status);
    if (filter === 'ISSUE') return ['CANCELLED', 'RETURN_REQUESTED', 'REFUNDED'].includes(o.status);
    return o.status === filter;
  };

  const filteredOrders = shownOrders.filter((o) => matchesFilter(o, statusFilter));
  // "Clear all" only takes away finished orders (completed, cancelled, refunded).
  // Orders still in progress are never cleared by it.
  const finishedOrders = filteredOrders.filter((o) =>
    FINISHED_STATUSES.includes(o.status)
  );

  return (
    <div
      className={embedded ? 'tx-embedded' : 'tx-overlay'}
      {...(embedded ? {} : backdropClose(onClose))}
    >
      <div
        className={embedded ? 'tx-hub-embedded' : 'tx-hub'}
        onClick={(e) => e.stopPropagation()}
      >
        {!embedded && (
          <div className="tx-header">
            <h2>Orders Hub</h2>
            <button className="tx-close" onClick={onClose}>✕</button>
          </div>
        )}

        <div className="tx-body">
          <label className="tx-mode-select">
            <span>View</span>
            <select
              value={role}
              onChange={(e) => {
                setRole(e.target.value);
                setStatusFilter('ALL');
              }}
            >
              <option value="BUYER">My Orders</option>
              <option value="SELLER">Seller Center</option>
            </select>
          </label>

          {/* Filter Tabs */}
          <div className="tx-tabs">
            {[
              { id: 'ALL', label: 'All' },
              { id: 'UNPAID', label: 'To Pay' },
              { id: 'DELIVERING', label: 'Delivering' },
              { id: 'AWAITING_SHIPMENT', label: 'To Ship' },
              { id: 'IN_TRANSIT', label: 'In Transit' },
              { id: 'DELIVERED', label: 'Delivered' },
              { id: 'COMPLETED', label: role === 'BUYER' ? 'Received' : 'Completed' },
              { id: 'ISSUE', label: 'Cancel / Refund' },
            ]
              // Seller Center has no To Pay / To Ship / In Transit tabs;
              // "Delivering" is a Seller Center tab only.
              .filter((t) =>
                role === 'SELLER'
                  ? !['UNPAID', 'AWAITING_SHIPMENT', 'IN_TRANSIT', 'DELIVERED'].includes(t.id)
                  : !['DELIVERING', 'UNPAID', 'IN_TRANSIT', 'DELIVERED'].includes(t.id)
              )
              .map((t) => {
              // How many orders are in this tab (badge hidden when 0).
              const count = shownOrders.filter((o) => matchesFilter(o, t.id)).length;
              return (
                <button
                  key={t.id}
                  className={statusFilter === t.id ? 'active' : ''}
                  onClick={() => setStatusFilter(t.id)}
                >
                  {t.label}
                  {count > 0 && (
                    <span
                      className="tx-tab-badge"
                      aria-label={`${count} ${count === 1 ? 'order' : 'orders'}`}
                    >
                      {count > 99 ? '99+' : count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {errorMsg && <div className="tx-error-banner">{errorMsg}</div>}

          <div className="tx-results-scroll" key={`${role}-${statusFilter}`}>
            {/* Orders List */}
            {filteredOrders.length === 0 ? (
              <div className="tx-empty">No orders in this tab yet.</div>
            ) : (
              <div className="tx-order-list">
                {finishedOrders.length > 0 && (
                  <div className="tx-clear-row">
                    {confirmClearAll ? (
                      <div className="tx-confirm-box">
                        <span>
                          Remove {finishedOrders.length} completed or cancelled{' '}
                          {finishedOrders.length === 1 ? 'order' : 'orders'} from this list?
                          Orders still in progress will stay. This only clears your list.
                        </span>
                        <button
                          className="tx-btn-confirm-remove"
                          onClick={() => hideOrders(finishedOrders.map(orderKey))}
                        >
                          Yes, clear
                        </button>
                        <button className="tx-btn-ghost" onClick={() => setConfirmClearAll(false)}>
                          Keep
                        </button>
                      </div>
                    ) : (
                      <button className="tx-btn-remove" onClick={() => setConfirmClearAll(true)}>
                        Clear completed &amp; cancelled ({finishedOrders.length})
                      </button>
                    )}
                  </div>
                )}
                {filteredOrders.map((order) => {
                  const meta =
                    order.sellerStage === 'DELIVERING'
                      ? { label: 'Delivering', cls: 'transit' }
                      : role === 'BUYER' && order.status === 'COMPLETED'
                      ? { label: 'Received', cls: 'ok' }
                      : STATUS_META[order.status] || { label: order.status, cls: 'info' };
                  const isBusy = busyId === order.id;
                  const isExpanded = expandedId === order.id;

                  return (
                    <div key={order.id} className="tx-order-card" data-status={order.status}>
                      <div className="tx-order-top">
                        <div>
                          <strong>{order.order_number}</strong>
                          <span className="tx-muted"> · {order.payment_method} ({order.payment_status})</span>
                        </div>
                        <span className={`tx-status ${meta.cls}`}>{meta.label}</span>
                      </div>

                      <div className="tx-order-dates">
                        {order.created_at && (
                          <span>Ordered: {formatOrderTime(order.created_at)}</span>
                        )}
                        {order.timeline.map(([label, at]) => (
                          <span key={label}>
                            {label}: {formatOrderTime(at)}
                          </span>
                        ))}
                      </div>

                      {order.cancelReason && order.status === 'CANCELLED' && (
                        <div className="tx-muted tx-cancel-reason">{order.cancelReason}</div>
                      )}

                      <div className="tx-product-row">
                        {order.item_snapshot?.image && (
                          <img src={order.item_snapshot.image} alt="" className="tx-thumb-sm" />
                        )}
                        <div className="tx-product-info">
                          <h4>{order.item_snapshot?.title}</h4>
                          <div className="tx-muted">
                            Size: <strong>{order.shoe_size}</strong> · Qty: <strong>{order.quantity}</strong>
                            {order.tracking_number && (
                              <> · Tracking: <code className="tx-track">{order.courier_name} #{order.tracking_number}</code></>
                            )}
                          </div>
                        </div>
                        <div className="tx-order-price">
                          <strong>{formatPHP(order.grand_total)}</strong>
                          {role === 'SELLER' && (
                            <small>Net: {formatPHP(order.seller_net_payout)}</small>
                          )}
                        </div>
                      </div>

                      {/* Action Bar (Driven Strictly by Role + Current Status) */}
                      <div className="tx-order-actions">
                        <button
                          className="tx-link"
                          onClick={() => setExpandedId(isExpanded ? null : order.id)}
                        >
                          {isExpanded ? 'Hide Timeline' : `Audit Timeline (${order.order_status_logs?.length || 0})`}
                        </button>

                        <div className="tx-btn-group">
                          {/* BUYER ACTIONS */}
                          {role === 'BUYER' && order.status === 'UNPAID' && (
                            <button
                              className="tx-btn-primary"
                              disabled={isBusy}
                              onClick={() => runAction(order.id, () => confirmPayment(order.id, 'SUCCESS'))}
                            >
                              Pay Now
                            </button>
                          )}
                          {role === 'BUYER' && ['UNPAID', 'AWAITING_SHIPMENT'].includes(order.status) && (
                            <button
                              className="tx-btn-ghost"
                              disabled={isBusy}
                              onClick={() =>
                                runAction(order.id, async () => {
                                  let done = false;
                                  let firstError = null;
                                  try {
                                    await transitionOrder({
                                      orderId: order.id,
                                      nextStatus: 'CANCELLED',
                                      actorRole: 'BUYER',
                                      note: 'Buyer changed mind before shipment',
                                    });
                                    done = true;
                                  } catch (err) {
                                    firstError = err;
                                  }
                                  // Tell the chat too: the seller sees it and the date and time are saved.
                                  try {
                                    await onOrderReceipt(order, 'cancelled');
                                    done = true;
                                  } catch (err) {
                                    if (!done) throw firstError || err;
                                  }
                                  // The pairs go back into the product's stock.
                                  try {
                                    await onOrderCancelled?.(order);
                                  } catch (stockErr) {
                                    console.warn('Could not return stock:', stockErr);
                                  }
                                  setStatusFilter('ISSUE');
                                })
                              }
                            >
                              Cancel Order
                            </button>
                          )}
                          {role === 'BUYER' && order.status === 'DELIVERED' && (
                            <>
                              <span className="tx-receive-q">Did you receive this order?</span>
                              <button
                                className="tx-btn-ghost"
                                disabled={isBusy}
                                onClick={() =>
                                  runAction(order.id, async () => {
                                    await onOrderReceipt(order, 'notreceived');
                                    // Show where the cancelled order went.
                                    setStatusFilter('ISSUE');
                                  })
                                }
                              >
                                Not Received
                              </button>
                              <button
                                className="tx-btn-primary"
                                disabled={isBusy}
                                onClick={() =>
                                  runAction(order.id, () =>
                                    onOrderReceipt(order, 'received')
                                  )
                                }
                              >
                                Received
                              </button>
                            </>
                          )}

                          {/* SELLER ACTIONS */}
                          {role === 'SELLER' && order.sellerStage === 'DELIVERING' && (
                            <>
                              <span className="tx-receive-q">Was it delivered?</span>
                              <button
                                className="tx-btn-ghost"
                                disabled={isBusy}
                                onClick={() =>
                                  runAction(order.id, async () => {
                                    // The answer goes into the chat (so the buyer sees it and the
                                    // order moves to Cancel / Refund), whether the order came
                                    // from the chat or from the order list.
                                    const threadKey =
                                      order.threadKey ||
                                      chatOrders.find(
                                        (c) => c.order_number === order.order_number
                                      )?.threadKey;
                                    let posted = false;
                                    if (threadKey) {
                                      await onChatOrderDelivery(
                                        { threadKey, order_number: order.order_number },
                                        'notdelivered'
                                      );
                                      posted = true;
                                    }
                                    if (!order.fromChat) {
                                      try {
                                        await transitionOrder({
                                          orderId: order.id,
                                          nextStatus: 'CANCELLED',
                                          actorRole: 'SELLER',
                                          note: 'Delivery failed — parcel not delivered',
                                        });
                                        posted = true;
                                      } catch (err) {
                                        // The chat answer already cancels it on screen.
                                        if (!posted) throw err;
                                        console.warn('Order list not updated:', err.message);
                                      }
                                    }
                                    if (!posted) {
                                      throw new Error("Could not find this order's chat.");
                                    }
                                    // Show where the cancelled order went.
                                    setStatusFilter('ISSUE');
                                  })
                                }
                              >
                                Not Delivered
                              </button>
                              <button
                                className="tx-btn-primary"
                                disabled={isBusy}
                                onClick={() =>
                                  runAction(order.id, async () => {
                                    // The answer goes into the chat so the date and time are
                                    // saved and the buyer sees it.
                                    const threadKey =
                                      order.threadKey ||
                                      chatOrders.find(
                                        (c) => c.order_number === order.order_number
                                      )?.threadKey;
                                    let posted = false;
                                    if (threadKey) {
                                      await onChatOrderDelivery(
                                        { threadKey, order_number: order.order_number },
                                        'delivered'
                                      );
                                      posted = true;
                                    }
                                    if (order.fromChat) {
                                      if (!posted) {
                                        throw new Error("Could not find this order's chat.");
                                      }
                                      setStatusFilter('COMPLETED');
                                      return;
                                    }
                                    try {
                                      // Walk the order through the steps it has left.
                                      const base = {
                                        orderId: order.id,
                                        actorRole: 'SELLER',
                                      };
                                      if (order.status === 'AWAITING_SHIPMENT') {
                                        await transitionOrder({
                                          ...base,
                                          nextStatus: 'AWAITING_COLLECTION',
                                          courier:
                                            order.shipping_method === 'EXPRESS'
                                              ? 'Flash Express'
                                              : 'J&T Express',
                                        });
                                      }
                                      if (order.status !== 'IN_TRANSIT') {
                                        await transitionOrder({
                                          ...base,
                                          nextStatus: 'IN_TRANSIT',
                                        });
                                      }
                                      await transitionOrder({
                                        ...base,
                                        nextStatus: 'DELIVERED',
                                        note: 'Seller marked the parcel as delivered',
                                      });
                                    } catch (err) {
                                      // The chat answer already completes it on screen.
                                      if (!posted) throw err;
                                      console.warn('Order list not updated:', err.message);
                                    }
                                    // Show where the completed order went.
                                    setStatusFilter('COMPLETED');
                                  })
                                }
                              >
                                Delivered
                              </button>
                            </>
                          )}
                          {role === 'SELLER' && order.status === 'RETURN_REQUESTED' && !order.fromChat && (
                            <button
                              className="tx-btn-danger"
                              disabled={isBusy}
                              onClick={() =>
                                runAction(order.id, () =>
                                  transitionOrder({
                                    orderId: order.id,
                                    nextStatus: 'REFUNDED',
                                    actorRole: 'SELLER',
                                    note: 'Seller approved return & refunded buyer',
                                  })
                                )
                              }
                            >
                              Approve Refund & Restore Stock
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="tx-remove-row">
                        {confirmRemoveKey === orderKey(order) ? (
                          <div className="tx-confirm-box">
                            <span>
                              This order is still in progress. Remove it from your list? It stays
                              active.
                            </span>
                            <button
                              className="tx-btn-confirm-remove"
                              onClick={() => hideOrders([orderKey(order)])}
                            >
                              Yes, remove
                            </button>
                            <button
                              className="tx-btn-ghost"
                              onClick={() => setConfirmRemoveKey(null)}
                            >
                              Keep
                            </button>
                          </div>
                        ) : (
                          <button
                            className="tx-btn-remove"
                            disabled={isBusy}
                            onClick={() =>
                              FINISHED_STATUSES.includes(order.status)
                                ? hideOrders([orderKey(order)])
                                : setConfirmRemoveKey(orderKey(order))
                            }
                          >
                            Remove
                          </button>
                        )}
                      </div>

                      {/* Audit Timeline */}
                      {isExpanded && (
                        <div className="tx-timeline">
                          {(order.order_status_logs || []).map((log) => (
                            <div key={log.id} className="tx-timeline-item">
                              <span className="tx-dot" />
                              <div>
                                <strong>{log.to_status}</strong> <span className="tx-muted">({log.actor_role})</span>
                                <p>{log.note}</p>
                                <small>{new Date(log.created_at).toLocaleString()}</small>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Seller transaction ledger */}
            {role === 'SELLER' && walletData?.ledger?.length > 0 && (
              <section className="tx-card" style={{ marginTop: 20 }}>
                <span className="tx-label">Payout Ledger</span>
                <table className="tx-ledger">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Type</th>
                      <th>Note</th>
                      <th style={{ textAlign: 'right' }}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {walletData.ledger.map((row) => (
                      <tr key={row.id}>
                        <td><code>{row.order_number}</code></td>
                        <td><span className="tx-ledger-tag">{row.entry_type}</span></td>
                        <td>{row.note}</td>
                        <td
                          className={Number(row.amount) >= 0 ? 'tx-ledger-positive' : 'tx-ledger-negative'}
                          style={{ textAlign: 'right' }}
                        >
                          {Number(row.amount) >= 0 ? '+' : ''}{formatPHP(row.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}