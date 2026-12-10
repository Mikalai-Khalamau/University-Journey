; boot.asm - загрузочный сектор: загрузка ядра по LBA и переход в защищённый режим
bits 16
org 0x7C00

KERNEL_SECTORS equ 64              ; должно совпадать с kernel.asm (64*512 = 32 КБ)

start:
    cli
    xor ax, ax
    mov ds, ax
    mov es, ax
    mov ss, ax
    mov sp, 0x7C00
    mov [BootDrive], dl

    ; включить A20 (быстрый способ через порт 0x92)
    in   al, 0x92
    or   al, 0000_0010b
    out  0x92, al

    ; читаем ядро (INT 13h, расширенное чтение) в 0x1000:0000 = физ. 0x10000
    mov dl, [BootDrive]
    mov si, DAP
    mov ah, 0x42
    int 0x13
    jc  disk_error

    ; переход в защищённый режим
    cli
    lgdt [gdt_desc]
    mov eax, cr0
    or  eax, 1
    mov cr0, eax
    jmp dword 0x08:0x00010000       ; 32-битный far jmp в ядро

disk_error:
    mov si, msgDE
.p: lodsb
    or al, al
    jz .hang
    mov ah, 0x0E
    int 0x10
    jmp .p
.hang:
    hlt
    jmp .hang

msgDE     db 'Disk read error', 0
BootDrive db 0

align 4
DAP:                                ; Disk Address Packet
    db 0x10, 0
    dw KERNEL_SECTORS               ; сколько секторов
    dw 0x0000, 0x1000               ; смещение:сегмент буфера
    dq 1                            ; начальный LBA (сектор 1, после загрузчика)

align 8
gdt_start:
    dq 0x0000000000000000           ; нулевой дескриптор
    dq 0x00CF9A000000FFFF           ; 0x08: код 4 ГБ
    dq 0x00CF92000000FFFF           ; 0x10: данные 4 ГБ
gdt_end:

gdt_desc:
    dw gdt_end - gdt_start - 1
    dd gdt_start

times 510-($-$$) db 0
dw 0xAA55