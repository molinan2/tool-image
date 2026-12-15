# tool-image

Stretch, resize, or convert images from the command line.

Requires Node.js 24+ and ImageMagick 7 (`magick` on your PATH). Run
`npm install --global .` from this directory to install the command.

```sh
tool-image
tool-image photo.png --ar 16:9
tool-image ~/Pictures/photo.tif --resize 400 --format jpg
tool-image "~/Pictures/**/*.png" --ar 4:3 --resize 800 --format png
```

`--ar N:M` keeps one dimension and stretches the other, then applies gentle
sharpening. `--resize N` makes the longest side N pixels while preserving the
aspect ratio. When combined, stretching and sharpening come first.

The output keeps each input’s format by default. Use `--format png` or
`--format jpg` to override it. JPEG uses quality 90 and a white background for
transparent areas. For animated or multipage inputs, the first frame or page is used.

Outputs go beside their inputs. For `photo.png`, the suffix is `-ar16x9` for
`--ar 16:9`, `-400` for `--resize 400`, and `-ar16x9-400` when combined.
Conversion alone uses `-converted`. If the output already exists, the tool
appends `-2`, `-3`, and so on before the extension.
