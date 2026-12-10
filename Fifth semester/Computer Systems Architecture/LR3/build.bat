nasm -f bin kernel.asm -o kernel.bin
nasm -f bin boot.asm -o boot.bin
copy /b boot.bin + kernel.bin os.img
