import { useEffect, useState } from 'react';
import { backdropClose } from '../backdropClose';
import {
  DEFAULT_BUYER,
  DEFAULT_SELLER,
  confirmPayment,
  formatPHP,
  getActiveVouchers,
  placeOrder,
  previewCheckout,
  syncListingInventory,
} from '../../services/transactionService';
import './transactions.css';

export default function CheckoutSheet({
  product,
  profile,
  sizes = [],
  cartItems = null,
  getStock,
  renderAddressPicker,
  formatAddress,
  onOrderPlaced,
  onClose,
  onOrderComplete,
  onRemoveItem,
}) {
  // Sizes and stock come from the listing itself (same numbers as the product page).
  const sizeList = sizes.length > 0 ? sizes : [''];
  const stockOfLine = (prod, option) => {
    const n = Number(getStock ? getStock(prod, option) : 0);
    return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  };
  const stockFor = (option) => stockOfLine(product, option);

  // Items the server turned down because they are out of stock.
  const [soldOutKeys, setSoldOutKeys] = useState(() => new Set());

  // Orders belong to the logged-in account (falls back to the demo buyer).
  const buyerInfo = {
    ...DEFAULT_BUYER,
    id: profile?.id || DEFAULT_BUYER.id,
    name: profile?.name || DEFAULT_BUYER.name,
  };

  // Bag mode: every item in the bag is checked out together.
  const isCart = Array.isArray(cartItems) && cartItems.length > 0;
  const cartLines = isCart
    ? cartItems.map((it) => ({
        product: it,
        option: it.selectedOption || '',
        qty: Number(it.qty) || 1,
      }))
    : [];
  const cartSubtotal = cartLines.reduce(
    (sum, l) => sum + Number(l.product.price || 0) * l.qty,
    0
  );
  const cartShort = cartLines.find(
    (l) =>
      stockOfLine(l.product, l.option) < l.qty ||
      soldOutKeys.has(l.product.cartKey)
  );
  const [selectedSize, setSelectedSize] = useState(
    () => sizeList.find((o) => stockFor(o) > 0) ?? sizeList[0]
  );
  const [quantity, setQuantity] = useState(1);
  const [shippingMethod, setShippingMethod] = useState('STANDARD');
  const [paymentMethod, setPaymentMethod] = useState('COD');
  const [vouchers, setVouchers] = useState([]);
  const [voucherCode, setVoucherCode] = useState('');
  const [appliedVoucher, setAppliedVoucher] = useState('');
  const [preview, setPreview] = useState(null);
  // Delivery details come from the logged-in user's profile.
  const [address, setAddress] = useState({
    recipient: profile?.name || '',
    phone: profile?.phone || '',
    fullAddress: profile?.address || '',
  });
  const [editingAddress, setEditingAddress] = useState(false);
  // Address is chosen with the same tap-to-choose picker used at sign-up.
  const [addrObj, setAddrObj] = useState(
    profile?.addressObj || { country: '', region: '', province: '', city: '', barangay: '' }
  );
  const [street, setStreet] = useState('');
  const [postalCode, setPostalCode] = useState(profile?.addressObj?.postalCode || '');
  const rebuildAddress = (obj, st, pc) => {
    const text = formatAddress ? formatAddress({ ...obj, street: st, postalCode: pc }) : '';
    if (text) setAddress((prev) => ({ ...prev, fullAddress: text }));
  };

  // If the profile address/name changes, follow it.
  useEffect(() => {
    setAddress((prev) => ({
      ...prev,
      recipient: profile?.name || prev.recipient,
      phone: profile?.phone || prev.phone,
      fullAddress: profile?.address || prev.fullAddress,
    }));
  }, [profile?.name, profile?.phone, profile?.address]);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [lineKeys, setLineKeys] = useState(() =>
    (cartItems || []).map(() => crypto.randomUUID())
  );
  // Removing an item from the bag changes the order, so use fresh keys.
  const cartLineCount = (cartItems || []).length;
  useEffect(() => {
    setLineKeys(Array.from({ length: cartLineCount }, () => crypto.randomUUID()));
    setIdempotencyKey(crypto.randomUUID());
  }, [cartLineCount]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pendingPaymentOrder, setPendingPaymentOrder] = useState(null);
  const [orderConfirmation, setOrderConfirmation] = useState(null);

  const unitPrice = Number(product?.price || 0);
  const availableStock = stockFor(selectedSize);
  const sizeLabel = (o) => o || 'One size';

  // Never let the quantity go above what is left.
  useEffect(() => {
    setQuantity((q) => Math.max(1, Math.min(q, availableStock || 1)));
  }, [availableStock]);

  // Load vouchers
  useEffect(() => {
    if (!product) return;
    let active = true;
    getActiveVouchers()
      .then((vList) => {
        if (active) setVouchers(vList);
      })
      .catch((err) => setErrorMsg(err.message));
    return () => { active = false; };
  }, [product]);

  // Recalculate totals on the server whenever qty, shipping, or voucher changes
  useEffect(() => {
    if (!product) return;
    let active = true;
    previewCheckout({
      unitPrice: isCart ? cartSubtotal : unitPrice,
      quantity: isCart ? 1 : quantity,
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
  }, [product, unitPrice, quantity, appliedVoucher, shippingMethod, isCart, cartSubtotal]);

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
    setLineKeys(cartLines.map(() => crypto.randomUUID()));
  };

  const handlePlaceOrder = async () => {
    if (submitting) return;
    if (isCart ? cartShort : availableStock < quantity) return;
    if (!address.fullAddress.trim()) {
      setEditingAddress(true);
      setErrorMsg('Please add a delivery address (you can set it in your profile).');
      return;
    }
    setSubmitting(true);
    setErrorMsg('');

    const shippingAddress = {
      recipient: address.recipient,
      phone: address.phone,
      fullAddress: address.fullAddress,
    };

    if (isCart) {
      const placed = [];
      const soldOut = [];
      let failedLine = null;
      try {
        for (let i = 0; i < cartLines.length; i += 1) {
          const line = cartLines[i];
          failedLine = line;
          let order;
          try {
            await syncListingInventory(line.product.id, sizeLabel(line.option));
            order = await placeOrder({
            idempotencyKey: lineKeys[i],
            buyer: buyerInfo,
            seller: {
              id:
                line.product.sellerId ||
                line.product.ownerId ||
                DEFAULT_SELLER.id,
              name:
                line.product.sellerName ||
                line.product.seller?.name ||
                DEFAULT_SELLER.name,
            },
            listing: line.product,
            shoeSize: sizeLabel(line.option),
            quantity: line.qty,
            shippingAddress,
            shippingMethod,
            paymentMethod,
            // The voucher is used once, on the first order.
            voucherCode: i === 0 ? preview?.voucher_code || null : null,
            });
          } catch (lineErr) {
            // One sold-out pair must not stop the rest of the bag.
            if (/INSUFFICIENT_STOCK|not enough stock/i.test(String(lineErr?.message))) {
              soldOut.push(line);
              continue;
            }
            throw lineErr;
          }
          placed.push({ order, line });
        }
        failedLine = null;
        if (soldOut.length > 0) {
          setSoldOutKeys((prev) => {
            const next = new Set(prev);
            soldOut.forEach((l) => next.add(l.product.cartKey));
            return next;
          });
          const names = soldOut
            .map((l) => `"${l.product.name}"${l.option ? ` (size ${l.option})` : ''}`)
            .join(', ');
          setErrorMsg(
            `${names} ${soldOut.length > 1 ? 'are' : 'is'} sold out. ` +
              (placed.length > 0
                ? `Your other ${placed.length === 1 ? 'item was' : `${placed.length} items were`} ordered. `
                : '') +
              'Tap Remove on the sold-out item to continue.'
          );
        }
      } catch (err) {
        const raw = String(err?.message || 'Something went wrong.');
        const label = failedLine
          ? `"${failedLine.product.name}"${failedLine.option ? ` (size ${failedLine.option})` : ''}`
          : 'An item';
        const reason = /INSUFFICIENT_STOCK|not enough stock/i.test(raw)
          ? `${label} just ran out of stock. Tap Remove on it to continue with the rest.`
          : raw;
        setErrorMsg(
          placed.length > 0
            ? `${placed.length} of ${cartLines.length} items ordered successfully. ${reason}`
            : reason
        );
      }

      if (placed.length > 0) {
        try {
          await onOrderPlaced?.(
            placed.map((x) => x.order),
            {
              items: placed.map((x) => x.line.product),
              partial: placed.length < cartLines.length,
            }
          );
        } catch (stockErr) {
          console.warn('Could not update stock after order:', stockErr);
        }
        if (placed.length === cartLines.length) {
          const first = placed[0].order;
          const summary = {
            ...first,
            order_number:
              placed.length > 1
                ? `${first.order_number} +${placed.length - 1} more`
                : first.order_number,
            grand_total: placed.reduce((sum, x) => sum + Number(x.order.grand_total || 0), 0),
            quantity: placed.reduce((sum, x) => sum + x.line.qty, 0),
            shoe_size: placed.length > 1 ? 'Various' : first.shoe_size,
            item_snapshot: {
              title:
                placed.length > 1
                  ? `${placed.length} items from your bag`
                  : first.item_snapshot?.title,
              image: placed[0].line.product.image,
            },
          };
          const unpaid = placed.find((x) => x.order.status === 'UNPAID');
          if (unpaid) setPendingPaymentOrder(unpaid.order);
          else setOrderConfirmation({ order: summary, type: 'placed' });
        }
      }
      setSubmitting(false);
      return;
    }

    try {
      await syncListingInventory(product.id, sizeLabel(selectedSize));
      const order = await placeOrder({
        idempotencyKey,
        buyer: buyerInfo,
        seller: {
          id: product.sellerId || product.ownerId || DEFAULT_SELLER.id,
          name:
            product.sellerName || product.seller?.name || DEFAULT_SELLER.name,
        },
        listing: product,
        shoeSize: sizeLabel(selectedSize),
        quantity,
        shippingAddress,
        shippingMethod,
        paymentMethod,
        voucherCode: preview?.voucher_code || null,
      });

      // Take the pairs out of the listing's stock.
      try {
        await onOrderPlaced?.(order, { option: selectedSize, qty: quantity });
      } catch (stockErr) {
        console.warn('Could not update stock after order:', stockErr);
      }

      if (order.status === 'UNPAID') {
        setPendingPaymentOrder(order);
      } else {
        setOrderConfirmation({ order, type: 'placed' });
      }
    } catch (err) {
      setErrorMsg(err.message);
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
    <div className="tx-overlay" {...backdropClose(onClose)}>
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
                  Size: {orderConfirmation.order.shoe_size || sizeLabel(selectedSize)}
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
                  type="tel"
                  inputMode="tel"
                  onChange={(e) =>
                    setAddress({ ...address, phone: e.target.value.replace(/[^\d+\s()-]/g, '') })
                  }
                  placeholder="Mobile number"
                />
                {renderAddressPicker ? (
                  <>
                    {renderAddressPicker(addrObj, (next) => {
                      setAddrObj(next);
                      rebuildAddress(next, street, postalCode);
                    })}
                    <input
                      value={street}
                      onChange={(e) => {
                        setStreet(e.target.value);
                        rebuildAddress(addrObj, e.target.value, postalCode);
                      }}
                      placeholder="House no. / Street (optional)"
                    />
                    <input
                      value={postalCode}
                      inputMode="numeric"
                      maxLength={10}
                      onChange={(e) => {
                        const v = e.target.value.replace(/[^A-Za-z0-9 -]/g, '');
                        setPostalCode(v);
                        rebuildAddress(addrObj, street, v);
                      }}
                      placeholder="Postal code"
                    />
                  </>
                ) : (
                  <input
                    value={address.fullAddress}
                    onChange={(e) => setAddress({ ...address, fullAddress: e.target.value })}
                    placeholder="Street, Barangay, City"
                  />
                )}
              </div>
            ) : (
              <div className="tx-address-display">
                <strong>{address.recipient || 'Add recipient name'}</strong>
                {' · '}
                {address.phone || 'Add mobile number'}
                <p>{address.fullAddress || 'No address yet. Tap Edit or set it in your profile.'}</p>
              </div>
            )}
          </section>

          {/* 2. Product + Live Stock Size Picker */}
          <section className="tx-card">
            <div className="tx-seller-line">
              <span>
                {isCart ? (
                  <strong>Your bag ({cartLines.length} {cartLines.length === 1 ? 'item' : 'items'})</strong>
                ) : (
                  <>Store: <strong>{product.sellerName || DEFAULT_SELLER.name}</strong></>
                )}
              </span>
              <span className="tx-verified">Verified Authenticity</span>
            </div>

            {isCart ? (
              cartLines.map((line, i) => {
                const left = stockOfLine(line.product, line.option);
                return (
                  <div className="tx-product-row" key={line.product.cartKey || i}>
                    {line.product.image && (
                      <img src={line.product.image} alt={line.product.name} className="tx-thumb" />
                    )}
                    <div className="tx-product-info">
                      <h3>{line.product.name}</h3>
                      <div className="tx-stock-note">
                        {line.option ? `Size ${line.option} · ` : ''}
                        Qty {line.qty} × {formatPHP(Number(line.product.price || 0))}
                      </div>
                      <div className="tx-price-main">
                        {formatPHP(Number(line.product.price || 0) * line.qty)}
                      </div>
                      {soldOutKeys.has(line.product.cartKey) && left >= line.qty && (
                        <div className="tx-error-inline">
                          Sold out. Remove it to continue.
                        </div>
                      )}
                      {left < line.qty && (
                        <div className="tx-error-inline">
                          {left <= 0 ? 'Sold out' : `Only ${left} left`}. Lower the quantity in your bag.
                        </div>
                      )}
                    </div>
                    {onRemoveItem && (
                      <button
                        type="button"
                        className="tx-remove-btn"
                        disabled={submitting}
                        onClick={() => onRemoveItem(line.product.cartKey)}
                        aria-label={`Remove ${line.product.name} from bag`}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                );
              })
            ) : (
              <>
            <div className="tx-product-row">
              {product.image && <img src={product.image} alt={product.name} className="tx-thumb" />}
              <div className="tx-product-info">
                <h3>{product.name || product.title}</h3>
                <div className="tx-price-main">{formatPHP(unitPrice)}</div>
                <div className="tx-stock-note">
                  {availableStock > 0
                    ? `${availableStock} pair(s) available${selectedSize ? ` in ${selectedSize}` : ''}`
                    : `Out of stock${selectedSize ? ` in ${selectedSize}` : ''}`}
                </div>
              </div>
            </div>

            <div className="tx-size-grid">
              {sizeList.map((size) => {
                const qtyLeft = stockFor(size);
                return (
                  <button
                    key={size}
                    type="button"
                    disabled={qtyLeft === 0}
                    className={`tx-pill ${selectedSize === size ? 'active' : ''}`}
                    onClick={() => handleSizeChange(size)}
                  >
                    <span>{sizeLabel(size)}</span>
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
              </>
            )}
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
            <div className="tx-footer-total">{formatPHP(preview?.grand_total ?? (isCart ? cartSubtotal : unitPrice))}</div>
          </div>
          <button
            className="tx-cta"
            disabled={submitting || (isCart ? Boolean(cartShort) : availableStock < quantity)}
            onClick={handlePlaceOrder}
          >
            {submitting
              ? 'Processing...'
              : !isCart && availableStock === 0
                ? 'Sold Out'
                : 'Place Order'}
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