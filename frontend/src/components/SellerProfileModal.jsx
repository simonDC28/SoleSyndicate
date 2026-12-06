import { useState } from 'react';
import { backdropClose } from './backdropClose';
import { Message2 } from 'pulsoicon-react';
import LocationPin from './LocationPin';
import { getSellerRatingSummary, formatPeso } from '../data/storeData';

function initialsOf(name = 'SS') {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'SS'
  );
}

function Stars({ value }) {
  const filled = Math.round(Number(value) || 0);
  return (
    <span className="sp-stars" aria-label={`${filled} out of 5 stars`}>
      {'★'.repeat(filled)}
      <span className="sp-stars-off">{'★'.repeat(Math.max(0, 5 - filled))}</span>
    </span>
  );
}

/**
 * Public seller profile: banner, products, reviews and about.
 * products = every listing by this seller; reviews come from the seller directory.
 */
export default function SellerProfileModal({
  seller,
  products,
  currentUser = null,
  reviewsMap,
  onSubmitReview,
  onDeleteReview,
  onRequireLogin,
  initialTab = 'products',
  isOwnProfile = false,
  onClose,
  onOpenProduct,
  onChat
}) {
  const [tab, setTab] = useState(initialTab);
  const summary = getSellerRatingSummary(seller, reviewsMap);
  const reviews = summary.reviews;
  const myEmail = currentUser?.email?.trim().toLowerCase() || '';
  const myReview = myEmail
    ? reviews.find((r) => r.reviewerEmail === myEmail)
    : null;
  const [draftRating, setDraftRating] = useState(5);
  const [draftComment, setDraftComment] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [reviewSaved, setReviewSaved] = useState(false);

  const submitReview = (e) => {
    e.preventDefault();
    setReviewError('');
    const result = onSubmitReview({
      sellerName: seller.name,
      rating: draftRating,
      comment: draftComment
    });
    if (!result?.ok) {
      setReviewError(result?.error || 'Could not save your review.');
      return;
    }
    setDraftComment('');
    setReviewSaved(true);
    setTimeout(() => setReviewSaved(false), 3000);
  };
  // 0.0 until the seller has real reviews (same number the product cards show).
  const shownRating = summary.count > 0 ? summary.rating : '0.0';
  const totalReviews = summary.count;

  return (
    <div
      className="qv-backdrop"
      {...backdropClose(onClose)}
      role="dialog"
      aria-modal="true"
      aria-label={`${seller.name} seller profile`}
    >
      <div className="profile-modal sp-modal" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="qv-close"
          aria-label="Close seller profile"
          onClick={onClose}
        >
          ✕
        </button>

        <div className="profile-banner-card">
          <div className="profile-banner-avatar">
            {seller.avatar ? (
              <img src={seller.avatar} alt={seller.name} />
            ) : (
              <span>{initialsOf(seller.name)}</span>
            )}
          </div>

          <div className="profile-banner-info">
            <div className="profile-banner-name-row">
              <h2>{seller.name}</h2>
              <span className="qv-verified-seller-pill">VERIFIED SELLER</span>
            </div>
            <div className="profile-banner-meta">
              {seller.location && (
                <span>
                  <LocationPin /> {seller.location}
                </span>
              )}
              <span>
                <Stars value={shownRating} />{' '}
                <strong>{shownRating}</strong>{' '}
                ({totalReviews} {totalReviews === 1 ? 'review' : 'reviews'})
              </span>
            </div>
            {seller.bio && <p className="profile-banner-bio">{seller.bio}</p>}
          </div>

          <div className="profile-stats-row">
            <div className="profile-stat-box">
              <strong>{products.length}</strong>
              <span>Listings</span>
            </div>
            <div className="profile-stat-box">
              <strong>{shownRating}</strong>
              <span>Rating</span>
            </div>
            <div className="profile-stat-box">
              <strong>{totalReviews}</strong>
              <span>Reviews</span>
            </div>
          </div>
        </div>

        {!isOwnProfile && products.length > 0 && (
          <button
            type="button"
            className="sp-chat-btn"
            onClick={() => onChat(products[0])}
          >
            <Message2 color="#ffffff" size={16} /> Message {seller.name.split(' ')[0]}
          </button>
        )}

        <div className="profile-tabs" role="tablist">
          {[
            ['products', `Products (${products.length})`],
            ['reviews', `Reviews (${totalReviews})`],
            ['about', 'About']
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`profile-tab-btn ${tab === id ? 'active' : ''}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="profile-tab-panel">
          {tab === 'products' &&
            (products.length === 0 ? (
              <div className="profile-empty-box">
                <p>This seller has no active listings right now.</p>
              </div>
            ) : (
              <div className="sp-products-grid">
                {products.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="sp-product-card"
                    onClick={() => onOpenProduct(p)}
                  >
                    <div className="sp-product-media">
                      <img src={p.image} alt={p.name} loading="lazy" />
                    </div>
                    <span className="sp-product-brand">{p.brand}</span>
                    <strong className="sp-product-name">{p.name}</strong>
                    <span className="sp-product-price">
                      {formatPeso(p.price)}
                      {p.originalPrice && (
                        <s className="sp-product-orig">{formatPeso(p.originalPrice)}</s>
                      )}
                    </span>
                  </button>
                ))}
              </div>
            ))}

          {tab === 'reviews' && (
            <div className="sp-reviews">
              {/* WRITE A REVIEW */}
              {isOwnProfile ? (
                <div className="sp-review-note">
                  This is your profile. Buyers can leave reviews here, and you
                  can also see them under Account &rarr; My Reviews.
                </div>
              ) : !currentUser ? (
                <div className="sp-review-note">
                  <span>Bought from {seller.name.split(' ')[0]}? Share your experience.</span>
                  <button
                    type="button"
                    className="sp-review-login-btn"
                    onClick={onRequireLogin}
                  >
                    Sign in to write a review
                  </button>
                </div>
              ) : (
                <form className="sp-review-form" onSubmit={submitReview}>
                  <strong>
                    {myReview ? 'Update your review' : `Review ${seller.name}`}
                  </strong>
                  <div className="sp-star-picker" role="radiogroup" aria-label="Your rating">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={draftRating === n}
                        aria-label={`${n} star${n > 1 ? 's' : ''}`}
                        className={n <= draftRating ? 'on' : ''}
                        onClick={() => setDraftRating(n)}
                      >
                        ★
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={3}
                    maxLength={400}
                    value={draftComment}
                    onChange={(e) => setDraftComment(e.target.value)}
                    placeholder={
                      myReview
                        ? 'Write a new comment to replace your old review...'
                        : 'How was the meetup, packaging, or the pair itself?'
                    }
                  />
                  {reviewError && (
                    <div className="sell-form-error">{reviewError}</div>
                  )}
                  {reviewSaved && (
                    <div className="profile-saved-toast">
                      ✓ Review saved. Thanks for helping the community!
                    </div>
                  )}
                  <button type="submit" className="sell-submit-btn">
                    {myReview ? 'Update Review' : 'Post Review'}
                  </button>
                </form>
              )}

              {/* REVIEW LIST */}
              {reviews.length === 0 ? (
                <div className="profile-empty-box">
                  <p>No reviews yet. Be the first to review this seller.</p>
                </div>
              ) : (
                <>
                  <div className="sp-reviews-summary">
                    <strong>{shownRating}</strong>
                    <div>
                      <Stars value={shownRating} />
                      <span>
                        Based on {totalReviews}{' '}
                        {totalReviews === 1 ? 'review' : 'reviews'}
                      </span>
                    </div>
                  </div>
                  {reviews.map((r) => (
                    <article key={r.id} className="sp-review">
                      <div className="sp-review-top">
                        <span className="sp-review-avatar">
                          {initialsOf(r.reviewerName)}
                        </span>
                        <div>
                          <strong>
                            {r.reviewerName}
                            {myEmail && r.reviewerEmail === myEmail && (
                              <em className="sp-review-you"> · YOU</em>
                            )}
                          </strong>
                          <Stars value={r.rating} />
                        </div>
                        <span className="sp-review-date">{r.createdAt}</span>
                      </div>
                      {r.comment && <p>{r.comment}</p>}
                      {r.shoeTitle && (
                        <span className="sp-review-bought">
                          Bought: {r.shoeTitle}
                        </span>
                      )}
                      {myEmail && r.reviewerEmail === myEmail && (
                        <button
                          type="button"
                          className="sp-review-delete"
                          onClick={() => onDeleteReview(r.id)}
                        >
                          Delete my review
                        </button>
                      )}
                    </article>
                  ))}
                </>
              )}
            </div>
          )}

          {tab === 'about' && (
            <div className="sp-about">
              <h3>About {seller.name}</h3>
              <p>{seller.bio || 'This seller has not added a bio yet.'}</p>
              <dl>
                {seller.location && (
                  <>
                    <dt>Location</dt>
                    <dd>
                      <LocationPin /> {seller.location}
                    </dd>
                  </>
                )}
                <dt>Rating</dt>
                <dd>
                  {shownRating} from {totalReviews}{' '}
                  {totalReviews === 1 ? 'review' : 'reviews'}
                </dd>
                <dt>Active listings</dt>
                <dd>{products.length}</dd>
                <dt>Status</dt>
                <dd>Verified seller</dd>
              </dl>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}