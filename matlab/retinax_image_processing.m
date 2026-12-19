% RetinaX Medical Image Processing Module (MATLAB Image Processing Toolbox)
% Called from Python via MATLAB Engine when licensed runtime is available.
% Preserves original input image and writes processed outputs separately.

function res = retinax_image_processing(inputPath, outDir)
    if ~exist(outDir, 'dir')
        mkdir(outDir);
    end

    rgb = imread(inputPath);
    if size(rgb, 3) == 1
        rgb = repmat(rgb, [1 1 3]);
    end
    [h, w, ~] = size(rgb);
    rgbD = im2double(rgb);

    % 1. Fundus FOV region extraction & exterior background removal
    gray = rgb2gray(rgbD);
    sumC = sum(rgbD, 3);
    spread = max(rgbD, [], 3) - min(rgbD, [], 3);
    warmFundus = (rgbD(:, :, 1) > 0.22) & ((rgbD(:, :, 1) - rgbD(:, :, 3)) > 0.07);
    exteriorSeed = (~warmFundus) & (sumC < 0.41 | rgbD(:, :, 1) < 0.20 | spread < 0.15);
    fgMask = ~imfill(~exteriorSeed, 'holes');
    se = strel('disk', max(3, round(min(h, w) * 0.025)));
    fgMask = imopen(fgMask | (gray > 0.16 & warmFundus), strel('disk', 3));
    fgInterior = imerode(fgMask, se);

    % 2. Green channel extraction (highest vascular contrast)
    green = rgbD(:, :, 2);
    imwrite(green, fullfile(outDir, 'green_matlab.png'));
    imwrite(fgMask, fullfile(outDir, 'fundus_mask_matlab.png'));

    % 3. Noise reduction & illumination normalization
    denoised = imgaussfilt(green, 1.0);
    bgIllum = imgaussfilt(denoised, max(9.0, min(h, w) * 0.035));
    normSub = max(0, bgIllum - denoised);

    % 4. Adaptive CLAHE enhancement on luminance channel without hue distortion
    lab = rgb2lab(rgbD);
    L = lab(:, :, 1) / 100.0;
    L_eq = adapthisteq(L, 'ClipLimit', 0.015, 'NumTiles', [8 8], 'Distribution', 'rayleigh');
    lab(:, :, 1) = (0.34 * L + 0.66 * L_eq) * 100.0;
    enhanced = min(max(lab2rgb(lab), 0), 1);
    enhanced(~repmat(fgMask, [1 1 3])) = 0;
    imwrite(enhanced, fullfile(outDir, 'enhanced_matlab.png'));

    % 5. Vessel extraction & bright optic disc localization
    vResp = imadjust(normSub .* double(fgInterior));
    vesselMask = imbinarize(vResp, 'adaptive', 'Sensitivity', 0.48) & fgInterior;
    vesselMask = bwareaopen(vesselMask, 16);
    imwrite(vesselMask, fullfile(outDir, 'vessel_mask_matlab.png'));

    discScore = (imgaussfilt(rgbD(:, :, 1), 6) * 0.55 + imgaussfilt(green, 6) * 0.45) .* double(fgInterior);
    [~, idxMax] = max(discScore(:));
    [dy, dx] = ind2sub([h, w], idxMax);
    [X, Y] = meshgrid(1:w, 1:h);
    discMask = ((X - dx).^2 + (Y - dy).^2) <= (min(h, w) * 0.095)^2;
    imwrite(discMask, fullfile(outDir, 'optic_disc_mask_matlab.png'));

    % 6. Image Quality Assessment metrics
    lap = fspecial('laplacian', 0.2);
    sharpness = var(imfilter(gray(fgInterior), lap));
    brightness = mean(gray(fgMask));
    contrast = std(gray(fgMask));
    overexp = mean(gray(fgMask) > 0.96);
    underexp = mean(gray(fgMask) < 0.08);
    visRatio = mean(fgMask(:));

    res = struct( ...
        'engine', 'matlab_ipt', ...
        'width', w, ...
        'height', h, ...
        'sharpness', sharpness * 1000.0, ...
        'brightness', brightness, ...
        'contrast', contrast, ...
        'overexposure', overexp, ...
        'underexposure', underexp, ...
        'visibility', visRatio ...
    );
end
