# Forge 1.12.2 splash assets

The Canvas2D port in `../../page/boot.js` follows the centered logo quad,
progress bar geometry and colors, and lower-right animation from Forge's
[`SplashProgress.java`](https://github.com/MinecraftForge/MinecraftForge/blob/1.12.x/src/main/java/net/minecraftforge/fml/client/SplashProgress.java)
(Minecraft Forge, copyright 2016–2020, LGPL-2.1). ForgeJS drives the progress
bar with its actual loader phases instead of Java's `ProgressManager` stack.
JVM heap metrics and the separate LWJGL display thread are not reproduced.

- `mojang.png`: unmodified `assets/minecraft/textures/gui/title/mojang.png`
  from the assets EPK embedded in this repository's `game/1.12.2/index.html`.
- `ascii.png`: unmodified `assets/minecraft/textures/font/ascii.png` from the
  same EPK.
- `forge.png`: unmodified [FML sprite sheet](https://github.com/MinecraftForge/MinecraftForge/blob/1.12.x/src/main/resources/assets/fml/textures/gui/forge.png)
  from the upstream Forge 1.12.x resources (32 frames).
