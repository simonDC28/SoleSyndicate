import { useEffect, useState } from 'react';
import {
  DEFAULT_BUYER,
  DEFAULT_SELLER,
  SHOE_SIZES,
  confirmPayment,
  formatPHP,
  getActiveVouchers,
  getListingStock,
  placeOrder,
  previewCheckout,
} from '../../services/transactionService';
import './transactions.css';

export default function CheckoutSheet({ product, onClose, onOrderComplete }) {
  const [stockMap, setStockMap] = useState({});
  const [selectedSize, setSelectedSize] = useState('US 9');
  const [quantity, setQuantity] = useState(1);
  const [shippingMethod, setShippingMethod] = useState('STANDARD');
  const [paymentMethod, setPaymentMethod] = useState('COD');
  const [vouchers, setVouchers] = useState([]);
  const [voucherCode, setVoucherCode] = useState('');
  const [appliedVoucher, setAppliedVoucher] = useState('');
  const [preview, setPreview] = useState(null);
  const [address, setAddress] = useState({
    recipient: DEFAULT_BUYER.name,
    phone: DEFAULT_BUYER.phone,
    fullAddress: DEFAULT_BUYER.address,
  });
  const [editingAddress, setEditingAddress] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pendingPaymentOrder, setPendingPaymentOrder] = useState(null);
  const [orderConfirmation, setOrderConfirmation] = useState(null);

  const unitPrice = Number(product?.price || 0);
  const availableStock = stockMap[selectedSize] ?? 0;

  // Load live DB stock + vouchers
  useEffect(() => {
    if (!product) return;
    let active = true;
    Promise.all([getListingStock(product.id), getActiveVouchers()])
      .then(([stock, vList]) => {
        if (!active) return;
        setStockMap(stock);
        setVouchers(vList);
        const firstInStock = SHOE_SIZES.find((s) => (stock[s] ?? 0) > 0);
        if (firstInStock) setSelectedSize(firstInStock);
      })
      .catch((err) => setErrorMsg(err.message));
    return () => { active = false; };
  }, [product]);

  // Recalculate totals on the server whenever qty, shipping, or voucher changes
  useEffect(() => {
    if (!product) return;
    let active = true;
    previewCheckout({
      unitPrice,
      quantity,
      voucherCode: appliedVoucher,
      shippingMethod,
    })
      .then((res) => {
        if (active) setPreview(res);
      })
      .catch((err) => {
        if (active) setErrorMsg(err.message);
      });
    return () => { active = false; };
  }, [product, unitPrice, quantity, appliedVoucher, shippingMethod]);

  if (!product) return null;

  const handleSizeChange = (size) => {
    setSelectedSize(size);
    setQuantity(1);
    setIdempotencyKey(crypto.randomUUID());
    setErrorMsg('');
  };

  const handleApplyVoucher = (code) => {
    const clean = code.trim().toUpperCase();
    setVoucherCode(clean);
    setAppliedVoucher(clean);
    setIdempotencyKey(crypto.randomUUID());
  };

  const handlePlaceOrder = async () => {
    if (submitting || availableStock < quantity) return;
    setSubmitting(true);
    setErrorMsg('');

    try {
      const order = await placeOrder({
        idempotencyKey,
        buyer: DEFAULT_BUYER,
        seller: {
          id: product.sellerId || DEFAULT_SELLER.id,
          name: product.sellerName || DEFAULT_SELLER.name,
        },
        listing: product,
        shoeSize: selectedSize,
        quantity,
        shippingAddress: address,
        shippingMethod,
        paymentMethod,
        voucherCode: preview?.voucher_code || null,
      });

      if (order.status === 'UNPAID') {
        setPendingPaymentOrder(order);
      } else {
        setOrderConfirmation({ order, type: 'placed' });
      }
    } catch (err) {
      setErrorMsg(err.message);
      // Refresh live stock in case another buyer grabbed the last pair
      getListingStock(product.id).then(setStockMap).catch(() => {});
      setIdempotencyKey(crypto.randomUUID());
    } finally {
      setSubmitting(false);
    }
  };

  const handlePaymentDecision = async (outcome) => {
    if (!pendingPaymentOrder || submitting) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      const updated = await confirmPayment(pendingPaymentOrder.id, outcome);
      setPendingPaymentOrder(null);
      setOrderConfirmation({
        order: updated,
        type: outcome === 'SUCCESS' ? 'paid' : 'failed',
      });
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="tx-overlay" onClick={onClose}>
      <div className="tx-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="tx-header">
          <div>
            <span className="tx-header-kicker">SOLE SYNDICATE</span>
            <h2>{orderConfirmation ? 'Order Update' : 'Checkout'}</h2>
          </div>
          <button className="tx-close" onClick={onClose} aria-label="Close">✕</button>
        </div>

        {orderConfirmation ? (
          <div className="tx-confirmation" role="status">
            <div className={`tx-confirmation-mark ${orderConfirmation.type}`}>
              {orderConfirmation.type === 'failed' ? '!' : '✓'}
            </div>
            <span className="tx-confirmation-kicker">
              {orderConfirmation.type === 'failed'
                ? 'PAYMENT UPDATE'
                : 'SOLE SYNDICATE ORDER'}
            </span>
            <h3>
              {orderConfirmation.type === 'paid'
                ? 'Payment confirmed'
                : orderConfirmation.type === 'failed'
                  ? 'Payment not completed'
                  : 'Order placed successfully'}
            </h3>
            <p>
              {orderConfirmation.type === 'paid'
                ? 'Your payment has been received. We will keep you updated as your sneaker is prepared.'
                : orderConfirmation.type === 'failed'
                  ? 'Your payment was not completed. You can review the order status in My Orders.'
                  : orderConfirmation.order.payment_method === 'COD'
                    ? 'Your order is confirmed. Payment is due when it arrives.'
                    : 'Your order has been confirmed and is being prepared.'}
            </p>
            <div className="tx-confirmation-summary">
              {(orderConfirmation.order.item_snapshot?.image || product.image) && (
                <img
                  src={orderConfirmation.order.item_snapshot?.image || product.image}
                  alt={orderConfirmation.order.item_snapshot?.title || product.name || product.title}
                  className="tx-thumb"
                />
              )}
              <div className="tx-confirmation-details">
                <strong>
                  {orderConfirmation.order.item_snapshot?.title || product.name || product.title}
                </strong>
                <span>
                  Size: {orderConfirmation.order.shoe_size || selectedSize}
                  {' · '}
                  Qty: {orderConfirmation.order.quantity || quantity}
                </span>
                <span>Order {orderConfirmation.order.order_number}</span>
              </div>
              <strong className="tx-confirmation-total">
                {formatPHP(orderConfirmation.order.grand_total ?? preview?.grand_total ?? unitPrice)}
              </strong>
            </div>
            <button
              type="button"
              className="tx-cta"
              onClick={() => onOrderComplete?.(orderConfirmation.order)}
            >
              {orderConfirmation.type === 'failed' ? 'View Order Status' : 'View My Orders'}
            </button>
            <button type="button" className="tx-btn-ghost" onClick={onClose}>
              Continue Shopping
            </button>
          </div>
        ) : (
          <>
        <div className="tx-body">
          {/* 1. Delivery Address */}
          <section className="tx-card">
            <div className="tx-card-row">
              <span className="tx-label">Delivery Address</span>
              <button className="tx-link" onClick={() => setEditingAddress((v) => !v)}>
                {editingAddress ? 'Done' : 'Edit'}
              </button>
            </div>
            {editingAddress ? (
              <div className="tx-address-form">
                <input
                  value={address.recipient}
                  onChange={(e) => setAddress({ ...address, recipient: e.target.value })}
                  placeholder="Recipient name"
                />
                <input
                  value={address.phone}
                  onChange={(e) => setAddress({ ...address, phone: e.target.value })}
                  placeholder="Mobile number"
                />
                <input
                  value={address.fullAddress}
                  onChange={(e) => setAddress({ ...address, fullAddress: e.target.value })}
                  placeholder="Street, Barangay, City"
                />
              </div>
            ) : (
              <div className="tx-address-display">
                <strong>{address.recipient}</strong> · {address.phone}
                <p>{address.fullAddress}</p>
              </div>
            )}
          </section>

          {/* 2. Product + Live Stock Size Picker */}
          <section className="tx-card">
            <div className="tx-seller-line">
              <span>Store: <strong>{product.sellerName || DEFAULT_SELLER.name}</strong></span>
              <span className="tx-verified">Verified Authenticity</span>
            </div>

            <div className="tx-product-row">
              {product.image && <img src={product.image} alt={product.name} className="tx-thumb" />}
              <div className="tx-product-info">
                <h3>{product.name || product.title}</h3>
                <div className="tx-price-main">{formatPHP(unitPrice)}</div>
                <div className="tx-stock-note">
                  {availableStock > 0 ? `${availableStock} pair(s) available in ${selectedSize}` : `Out of stock in ${selectedSize}`}
                </div>
              </div>
            </div>

            <div className="tx-size-grid">
              {SHOE_SIZES.map((size) => {
                const qtyLeft = stockMap[size] ?? 0;
                return (
                  <button
                    key={size}
                    type="button"
                    disabled={qtyLeft === 0}
                    className={`tx-pill ${selectedSize === size ? 'active' : ''}`}
                    onClick={() => handleSizeChange(size)}
                  >
                    <span>{size}</span>
                    <small>{qtyLeft === 0 ? 'Sold out' : `${qtyLeft} left`}</small>
                  </button>
                );
              })}
            </div>

            <div className="tx-qty-row">
              <span>Quantity</span>
              <div className="tx-stepper">
                <button
                  type="button"
                  disabled={quantity <= 1}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                >−</button>
                <span>{quantity}</span>
                <button
                  type="button"
                  disabled={quantity >= availableStock}
                  onClick={() => setQuantity((q) => Math.min(availableStock, q + 1))}
                >+</button>
              </div>
            </div>
          </section>

          {/* 3. Shipping Options */}
          <section className="tx-card">
            <span className="tx-label">Shipping Option</span>
            <div className="tx-option-grid">
              {[
                { id: 'STANDARD', name: 'Standard (J&T Express)', eta: '3–5 days', fee: 95 },
                { id: 'EXPRESS', name: 'Express (Flash Priority)', eta: '1–2 days', fee: 185 },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`tx-radio-card ${shippingMethod === opt.id ? 'active' : ''}`}
                  onClick={() => setShippingMethod(opt.id)}
                >
                  <div>
                    <strong>{opt.name}</strong>
                    <small>Est. {opt.eta}</small>
                  </div>
                  <span>{formatPHP(opt.fee)}</span>
                </button>
              ))}
            </div>
          </section>

          {/* 4. Platform Vouchers */}
          <section className="tx-card">
            <span className="tx-label">SoleSyndicate Vouchers</span>
            <div className="tx-voucher-bar">
              <input
                value={voucherCode}
                onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
                placeholder="Enter voucher code (e.g. SOLE10)"
              />
              <button type="button" onClick={() => handleApplyVoucher(voucherCode)}>Apply</button>
            </div>
            <div className="tx-voucher-chips">
              {vouchers.map((v) => (
                <button
                  key={v.code}
                  type="button"
                  className={`tx-chip ${preview?.voucher_code === v.code ? 'active' : ''}`}
                  onClick={() => handleApplyVoucher(preview?.voucher_code === v.code ? '' : v.code)}
                >
                  <strong>{v.code}</strong> · {v.title}
                </button>
              ))}
            </div>
            {preview?.voucher_error && <p className="tx-error-inline">{preview.voucher_error}</p>}
          </section>

          {/* 5. Payment Method */}
          <section className="tx-card">
            <span className="tx-label">Payment Method</span>
            <div className="tx-pay-grid tx-cod-grid">
              {[
                { id: 'COD', label: 'Cash on Delivery', sub: 'Pay upon arrival' },
              ].map((pm) => (
                <button
                  key={pm.id}
                  type="button"
                  className={`tx-radio-card ${paymentMethod === pm.id ? 'active' : ''}`}
                  onClick={() => setPaymentMethod(pm.id)}
                >
                  <div>
                    <strong>{pm.label}</strong>
                    <small>{pm.sub}</small>
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* 6. Server-Calculated Totals */}
          {preview && (
            <section className="tx-card tx-totals">
              <div className="tx-line"><span>Subtotal</span><span>{formatPHP(preview.subtotal)}</span></div>
              <div className="tx-line"><span>Shipping Fee</span><span>{formatPHP(preview.shipping_fee)}</span></div>
              {Number(preview.voucher_discount) > 0 && (
                <div className="tx-line tx-savings">
                  <span>Voucher ({preview.voucher_code})</span>
                  <span>−{formatPHP(preview.voucher_discount)}</span>
                </div>
              )}
              <div className="tx-line tx-grand">
                <span>Total</span>
                <span>{formatPHP(preview.grand_total)}</span>
              </div>
            </section>
          )}

          {errorMsg && <div className="tx-error-banner">{errorMsg}</div>}
        </div>

        {/* Sticky Checkout Footer */}
        <div className="tx-footer">
          <div>
            {Number(preview?.voucher_discount) > 0 && (
              <div className="tx-saved-pill">Saved {formatPHP(preview.voucher_discount)}</div>
            )}
            <div className="tx-footer-total">{formatPHP(preview?.grand_total ?? unitPrice)}</div>
          </div>
          <button
            className="tx-cta"
            disabled={submitting || availableStock < quantity}
            onClick={handlePlaceOrder}
          >
            {submitting ? 'Processing...' : availableStock === 0 ? 'Sold Out' : 'Place Order'}
          </button>
        </div>

        {/* Simulated Instant Payment Gateway for GCash / Maya / Card */}
        {pendingPaymentOrder && (
          <div className="tx-gateway-backdrop">
            <div className="tx-gateway-modal">
              <span className="tx-badge-live">{pendingPaymentOrder.payment_method} CHECKOUT</span>
              <h3>Authorize Payment</h3>
              <p className="tx-muted">Order {pendingPaymentOrder.order_number}</p>
              <div className="tx-gateway-amount">{formatPHP(pendingPaymentOrder.grand_total)}</div>
              <p className="tx-muted">
                Your order payment status and delivery progress are available in My Orders.
              </p>
              <div className="tx-gateway-actions">
                <button
                  className="tx-cta"
                  disabled={submitting}
                  onClick={() => handlePaymentDecision('SUCCESS')}
                >
                  Confirm Payment (Success)
                </button>
                <button
                  className="tx-btn-danger"
                  disabled={submitting}
                  onClick={() => handlePaymentDecision('FAILED')}
                >
                  Simulate Failed Payment (Tests Stock Rollback)
                </button>
              </div>
            </div>
          </div>
        )}
          </>
        )}
      </div>
    </div>
  );
}