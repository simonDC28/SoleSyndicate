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

export default function OrdersHubModal({
  initialTab = 'BUYER',
  userId,
  orderDecisions = {},
  onClose,
}) {
  const [role, setRole] = useState(initialTab);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [orders, setOrders] = useState([]);
  const [walletData, setWalletData] = useState(null);
  const [expandedId, setExpandedId] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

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
  const shownOrders = orders.map(withDecision);

  const matchesFilter = (o, filter) => {
    if (filter === 'ALL') return true;
    if (filter === 'ACTIVE') return ['PENDING_SELLER', 'UNPAID', 'AWAITING_SHIPMENT', 'AWAITING_COLLECTION', 'IN_TRANSIT', 'DELIVERED'].includes(o.status);
    if (filter === 'ISSUE') return ['CANCELLED', 'RETURN_REQUESTED', 'REFUNDED'].includes(o.status);
    return o.status === filter;
  };

  const filteredOrders = shownOrders.filter((o) => matchesFilter(o, statusFilter));

  return (
    <div className="tx-overlay" {...backdropClose(onClose)}>
      <div className="tx-hub" onClick={(e) => e.stopPropagation()}>
        <div className="tx-header">
          <h2>Orders Hub</h2>
          <button className="tx-close" onClick={onClose}>✕</button>
        </div>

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

          {/* Seller transaction KPIs */}
          {role === 'SELLER' && walletData && (
            <div className="tx-kpi-grid">
              <div className="tx-kpi">
                <span>Pending Transactions</span>
                <strong>{formatPHP(walletData.wallet.pending_escrow)}</strong>
                <small>Funds pending delivery confirmation</small>
              </div>
              <div className="tx-kpi highlight">
                <span>Available Payout</span>
                <strong>{formatPHP(walletData.wallet.available_balance)}</strong>
                <small>Withdrawable net earnings</small>
              </div>
              <div className="tx-kpi">
                <span>Platform Fees (5%)</span>
                <strong>{formatPHP(walletData.wallet.total_fees_paid)}</strong>
                <small>SoleSyndicate commission</small>
              </div>
            </div>
          )}

          {/* Filter Tabs */}
          <div className="tx-tabs">
            {[
              { id: 'ALL', label: 'All' },
              { id: 'UNPAID', label: 'To Pay' },
              { id: 'AWAITING_SHIPMENT', label: 'To Ship' },
              { id: 'IN_TRANSIT', label: 'In Transit' },
              { id: 'DELIVERED', label: 'Delivered' },
              { id: 'COMPLETED', label: 'Completed' },
              { id: 'ISSUE', label: 'Cancel / Refund' },
            ].map((t) => {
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
                {filteredOrders.map((order) => {
                  const meta = STATUS_META[order.status] || { label: order.status, cls: 'info' };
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
                                runAction(order.id, () =>
                                  transitionOrder({
                                    orderId: order.id,
                                    nextStatus: 'CANCELLED',
                                    actorRole: 'BUYER',
                                    note: 'Buyer changed mind before shipment',
                                  })
                                )
                              }
                            >
                              Cancel Order
                            </button>
                          )}
                          {role === 'BUYER' && order.status === 'DELIVERED' && (
                            <>
                              <button
                                className="tx-btn-ghost"
                                disabled={isBusy}
                                onClick={() =>
                                  runAction(order.id, () =>
                                    transitionOrder({
                                      orderId: order.id,
                                      nextStatus: 'RETURN_REQUESTED',
                                      actorRole: 'BUYER',
                                      note: 'Size/condition mismatch — return requested',
                                    })
                                  )
                                }
                              >
                                Request Return
                              </button>
                              <button
                                className="tx-btn-primary"
                                disabled={isBusy}
                                onClick={() =>
                                  runAction(order.id, () =>
                                    transitionOrder({
                                      orderId: order.id,
                                      nextStatus: 'COMPLETED',
                                      actorRole: 'BUYER',
                                    })
                                  )
                                }
                              >
                                Confirm Delivery
                              </button>
                            </>
                          )}

                          {/* SELLER ACTIONS */}
                          {role === 'SELLER' && order.status === 'AWAITING_SHIPMENT' && (
                            <button
                              className="tx-btn-primary"
                              disabled={isBusy}
                              onClick={() =>
                                runAction(order.id, () =>
                                  transitionOrder({
                                    orderId: order.id,
                                    nextStatus: 'AWAITING_COLLECTION',
                                    actorRole: 'SELLER',
                                    courier: order.shipping_method === 'EXPRESS' ? 'Flash Express' : 'J&T Express',
                                  })
                                )
                              }
                            >
                              Arrange Shipment & Generate Tracking
                            </button>
                          )}
                          {role === 'SELLER' && order.status === 'AWAITING_COLLECTION' && (
                            <button
                              className="tx-btn-primary"
                              disabled={isBusy}
                              onClick={() =>
                                runAction(order.id, () =>
                                  transitionOrder({
                                    orderId: order.id,
                                    nextStatus: 'IN_TRANSIT',
                                    actorRole: 'SELLER',
                                  })
                                )
                              }
                            >
                              Simulate Courier Pickup
                            </button>
                          )}
                          {role === 'SELLER' && order.status === 'IN_TRANSIT' && (
                            <button
                              className="tx-btn-primary"
                              disabled={isBusy}
                              onClick={() =>
                                runAction(order.id, () =>
                                  transitionOrder({
                                    orderId: order.id,
                                    nextStatus: 'DELIVERED',
                                    actorRole: 'SELLER',
                                  })
                                )
                              }
                            >
                              Simulate Delivered
                            </button>
                          )}
                          {role === 'SELLER' && order.status === 'RETURN_REQUESTED' && (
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