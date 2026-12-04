import { useState } from 'react';
import LocationPin from './LocationPin';
import { AVAILABLE_SHOE_SIZES } from '../data/storeData';
import { analyzeSneakerWithRoboflow } from '../services/roboflowScanner';

function compressImageFile(file, maxDim = 800, quality = 0.84) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => resolve(String(reader.result));
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function getInitials(name = 'SS') {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'SS'
  );
}

export default function SellModal({
  currentUser,
  isPublishing,
  sellFormError,
  setSellFormError,
  shoeBrand,
  setShoeBrand,
  customBrand,
  setCustomBrand,
  shoeName,
  setShoeName,
  shoeCategory,
  setShoeCategory,
  shoeCondition,
  setShoeCondition,
  shoePrice,
  setShoePrice,
  shoeOriginalPrice,
  setShoeOriginalPrice,
  shoeSizes,
  toggleShoeSize,
  shoeDescription,
  setShoeDescription,
  shoeImage,
  setShoeImage,
  setShoeImageFile,
  shoeImageUrlInput,
  setShoeImageUrlInput,
  onPublishListing,
  onOpenAccountHub,
  onClose
}) {
  const [isScanningPhoto, setIsScanningPhoto] = useState(false);
  const [photoScanStatus, setPhotoScanStatus] = useState(null);

  const handleShoePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setSellFormError('');
    setPhotoScanStatus(null);
    setIsScanningPhoto(true);

    try {
      const compressed = await compressImageFile(file, 800, 0.84);
      const scan = await analyzeSneakerWithRoboflow({
        imageDataUrl: compressed,
        modelHint: shoeName || shoeBrand
      });

      setPhotoScanStatus(scan);

      if (!scan.isAuthentic) {
        setShoeImage('');
        setShoeImageFile(null);
        setSellFormError(
          scan.verdict === 'fake'
            ? `Upload rejected: ${scan.verdictLabel} (${scan.confidence}% confidence). Only authentic sneakers may be listed.`
            : 'Upload rejected: No authentic sneaker could be verified in this photo. Please upload a clear side-profile sneaker photo.'
        );
        e.target.value = '';
        return;
      }

      setShoeImageFile(file);
      setShoeImage(compressed);
      setShoeImageUrlInput('');
    } catch (err) {
      setSellFormError(
        err.message ||
          'Unable to verify sneaker authenticity with Roboflow. Check VITE_ROBOFLOW_API_KEY and VITE_ROBOFLOW_MODEL in frontend/.env.'
      );
    } finally {
      setIsScanningPhoto(false);
    }
  };

  return (
    <div
      className="qv-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="sell-modal-title"
    >
      <div className="sell-modal" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="qv-close"
          aria-label="Close listing form"
          onClick={onClose}
        >
          ✕
        </button>

        <div className="sell-modal-header">
          <span className="sell-modal-eyebrow">
            SOLESYNDICATE SELLER PORTAL
          </span>
          <h2 id="sell-modal-title">List Your Sneakers for Sale</h2>
          <p>
            Visible to all shoppers—only your account ({currentUser.email}) can
            delete this listing.
          </p>
        </div>

        <div className="sell-connected-account">
          <div className="sell-connected-left">
            {currentUser.avatar ? (
              <img
                src={currentUser.avatar}
                alt={currentUser.name}
                className="sell-connected-avatar"
              />
            ) : (
              <div className="seller-mini-initials">
                {getInitials(currentUser.name)}
              </div>
            )}
            <div>
              <div className="sell-connected-name">
                Listing as <strong>{currentUser.name}</strong>
              </div>
              <div className="sell-connected-meta">
                <LocationPin /> {currentUser.location || 'Location not set'} •{' '}
                {currentUser.email}
              </div>
            </div>
          </div>

          <button
            type="button"
            className="sell-edit-account-btn"
            onClick={() => {
              onClose();
              onOpenAccountHub();
            }}
          >
            Edit Profile
          </button>
        </div>

        <form className="sell-form" onSubmit={onPublishListing}>
          <div className="sell-section-card">
            <div className="sell-section-title">
              <span>SNEAKER LISTING DETAILS</span>
            </div>

            <div className="sell-row-2">
              <div className="sell-field">
                <label htmlFor="shoe-brand">BRAND *</label>
                <select
                  id="shoe-brand"
                  value={shoeBrand}
                  onChange={(e) => setShoeBrand(e.target.value)}
                >
                  <option value="NIKE">NIKE</option>
                  <option value="ADIDAS">ADIDAS</option>
                  <option value="PUMA">PUMA</option>
                  <option value="JORDAN">JORDAN</option>
                  <option value="NEW BALANCE">NEW BALANCE</option>
                  <option value="ON CLOUD">ON CLOUD</option>
                  <option value="ASICS">ASICS</option>
                  <option value="CONVERSE">CONVERSE</option>
                  <option value="VANS">VANS</option>
                  <option value="OTHER">Other Brand...</option>
                </select>
              </div>

              <div className="sell-field">
                <label htmlFor="shoe-category">COLLECTION *</label>
                <select
                  id="shoe-category"
                  value={shoeCategory}
                  onChange={(e) => setShoeCategory(e.target.value)}
                >
                  <option value="Limited Edition">Limited Edition</option>
                  <option value="Performance Series">Performance Series</option>
                  <option value="Kids Collection">Kids Collection</option>
                </select>
              </div>
            </div>

            {shoeBrand === 'OTHER' && (
              <div className="sell-field">
                <label htmlFor="custom-brand">ENTER BRAND NAME *</label>
                <input
                  id="custom-brand"
                  type="text"
                  required
                  value={customBrand}
                  onChange={(e) => setCustomBrand(e.target.value)}
                  placeholder="e.g. Salomon, Reebok, Saucony"
                />
              </div>
            )}

            <div className="sell-field">
              <label htmlFor="shoe-model">SNEAKER MODEL NAME *</label>
              <input
                id="shoe-model"
                type="text"
                required
                value={shoeName}
                onChange={(e) => setShoeName(e.target.value)}
                placeholder="e.g. Nike Dunk Low Retro Panda"
              />
            </div>

            <div className="sell-row-2">
              <div className="sell-field">
                <label htmlFor="shoe-price">ASKING PRICE (USD) *</label>
                <input
                  id="shoe-price"
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={shoePrice}
                  onChange={(e) => setShoePrice(e.target.value)}
                  placeholder="145"
                />
              </div>

              <div className="sell-field">
                <label htmlFor="shoe-orig-price">RETAIL PRICE (OPTIONAL)</label>
                <input
                  id="shoe-orig-price"
                  type="number"
                  min="1"
                  step="1"
                  value={shoeOriginalPrice}
                  onChange={(e) => setShoeOriginalPrice(e.target.value)}
                  placeholder="180"
                />
              </div>
            </div>

            <div className="sell-field">
              <label htmlFor="shoe-condition">CONDITION / TAGLINE</label>
              <input
                id="shoe-condition"
                type="text"
                value={shoeCondition}
                onChange={(e) => setShoeCondition(e.target.value)}
                placeholder="Brand New Deadstock • Original Box"
              />
            </div>

            <div className="sell-field">
              <label>AVAILABLE SIZES *</label>
              <div className="sell-size-pills">
                {AVAILABLE_SHOE_SIZES.map((sz) => {
                  const active = shoeSizes.includes(sz);
                  return (
                    <button
                      key={sz}
                      type="button"
                      className={`sell-size-pill ${active ? 'active' : ''}`}
                      onClick={() => toggleShoeSize(sz)}
                    >
                      {sz}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="sell-field">
              <label>SNEAKER PHOTO (VERIFIED BY YOLOv11 BEFORE UPLOAD) *</label>
              <div className="sell-photo-row">
                <label className="sell-upload-pill">
                  📷 Upload Shoe Photo
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleShoePhotoUpload}
                    hidden
                  />
                </label>
              </div>

              {isScanningPhoto && (
                <div className="scanner-status loading">
                  Scanning sneaker with Roboflow YOLOv11 authenticity model...
                </div>
              )}

              {photoScanStatus && (
                <div
                  style={{
                    background: photoScanStatus.isAuthentic
                      ? '#ecfdf5'
                      : '#fef2f2',
                    color: photoScanStatus.isAuthentic ? '#065f46' : '#991b1b',
                    border: `1px solid ${
                      photoScanStatus.isAuthentic ? '#a7f3d0' : '#fecaca'
                    }`,
                    padding: '10px 12px',
                    borderRadius: '10px',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    marginTop: '8px'
                  }}
                >
                  {photoScanStatus.isAuthentic
                    ? `✓ ${photoScanStatus.verdictLabel} (${photoScanStatus.confidence}% confidence) — Ready to upload`
                    : `✕ ${photoScanStatus.verdictLabel} (${photoScanStatus.confidence}% confidence) — Upload blocked`}
                </div>
              )}

              {shoeImage && (
                <div className="sell-shoe-preview-box">
                  <img src={shoeImage} alt="Sneaker preview" />
                  <button
                    type="button"
                    onClick={() => {
                      setShoeImage('');
                      setShoeImageFile(null);
                      setShoeImageUrlInput('');
                      setPhotoScanStatus(null);
                    }}
                  >
                    Remove
                  </button>
                </div>
              )}
            </div>

            <div className="sell-field">
              <label htmlFor="shoe-desc">DESCRIPTION</label>
              <textarea
                id="shoe-desc"
                rows={2}
                value={shoeDescription}
                onChange={(e) => setShoeDescription(e.target.value)}
                placeholder="Colorway details, box condition, or sizing fit notes..."
              />
            </div>
          </div>

          {sellFormError && (
            <div className="sell-form-error">{sellFormError}</div>
          )}

          <div className="sell-modal-footer">
            <button
              type="button"
              className="sell-cancel-btn"
              disabled={isPublishing}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="sell-submit-btn"
              disabled={
                isPublishing ||
                isScanningPhoto ||
                !photoScanStatus?.isAuthentic
              }
            >
              {isScanningPhoto
                ? 'Verifying Authenticity...'
                : isPublishing
                ? 'Uploading Image & Saving to Supabase...'
                : 'Publish Listing to SoleSyndicate →'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}