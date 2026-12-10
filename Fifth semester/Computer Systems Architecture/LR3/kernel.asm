; kernel.asm - protected mode multitasking via hardware task switching (TSS)
; 3 tasks (A, B, C) are switched by timer interrupt (IRQ0, 100 Hz) using FAR JMP to TSS selector

bits 32
org 0x00010000

KERNEL_SECTORS equ 64
%define KERNEL_CS  0x08
%define KERNEL_DS  0x10
%define SEL_TSS_MAIN 0x18
%define SEL_TSS_A    0x20
%define SEL_TSS_B    0x28
%define SEL_TSS_C    0x30

%define VGA_MEM 0xB8000
%define COLS 80
%define ROWS 25
%define TASKS 3
%define PIT_DIVISOR 11932           ; 1193182 / 11932 ~ 100 Hz
%define DELAY 3000000

start:
    cli
    lgdt [gdt_desc]                 ; load our GDT
    jmp KERNEL_CS:.reload           ; far jump reloads CS from new GDT
.reload:
    mov ax, KERNEL_DS
    mov ds, ax
    mov es, ax
    mov fs, ax
    mov gs, ax
    mov ss, ax
    mov esp, kernel_stack_top

    call cls
    mov esi, banner
    mov edi, VGA_MEM + (0*COLS)*2
    call print_str
    mov esi, banner2
    mov edi, VGA_MEM + (1*COLS)*2
    call print_str
    mov esi, strSw
    mov edi, VGA_MEM + (3*COLS)*2
    call print_str
    mov esi, strRun
    mov edi, VGA_MEM + (3*COLS+30)*2
    call print_str

    ; fill TSS descriptors in GDT at runtime (base addresses are known only here)
    mov edi, gdt_tss_main
    mov eax, tss_main
    call set_tss_desc
    mov edi, gdt_tss_a
    mov eax, tss_a
    call set_tss_desc
    mov edi, gdt_tss_b
    mov eax, tss_b
    call set_tss_desc
    mov edi, gdt_tss_c
    mov eax, tss_c
    call set_tss_desc

    call idt_init                   ; setup interrupt table
    call pic_remap                  ; remap IRQs to vectors 0x20-0x2F
    mov al, 0xFE                    ; allow only IRQ0 (timer)
    out 0x21, al
    mov al, 0xFF                    ; disable all IRQs on secondary PIC
    out 0xA1, al
    call pit_init                   ; set timer to 100 Hz

    mov ax, SEL_TSS_MAIN
    ltr ax                          ; load Task Register: current task = main

    mov dword [current], 0
    jmp far [first_ptr]             ; HARDWARE task switch to task A (never returns)

.never:
    hlt
    jmp .never

first_ptr: dd 0
           dw SEL_TSS_A             ; selector of task A TSS

; build 32-bit TSS descriptor in GDT
; input: EAX = TSS base address, EDI = descriptor location in GDT
set_tss_desc:
    mov word [edi], 0x67            ; limit = 103 (TSS size is 104 bytes)
    mov [edi+2], ax                 ; base bits 15..0
    shr eax, 16
    mov [edi+4], al                 ; base bits 23..16
    mov byte [edi+5], 0x89          ; present, DPL=0, type 9 = available 32-bit TSS
    mov byte [edi+6], 0
    mov [edi+7], ah                 ; base bits 31..24
    ret

; clear screen
cls:
    pushad
    mov edi, VGA_MEM
    mov ecx, ROWS*COLS
    mov ax, 0x0720                  ; space char with white-on-black attribute
    rep stosw
    popad
    ret

; print string: ESI = string, EDI = video memory address
print_str:
    pushad
.n: lodsb
    test al, al
    jz .d
    mov ah, 0x0F
    stosw
    jmp .n
.d: popad
    ret

; put character at (x=DL, y=DH): AL = char, BH = color
putc_xy:
    pushad
    movzx ecx, dl
    movzx edx, dh
    imul edx, COLS
    add ecx, edx
    lea edi, [VGA_MEM + ecx*2]
    mov [edi], al
    mov [edi+1], bh
    popad
    ret

; clear one row: DH = row number
clear_row:
    pushad
    movzx eax, dh
    imul eax, eax, COLS
    lea edi, [VGA_MEM + eax*2]
    mov ecx, COLS
    mov ax, 0x0720
    rep stosw
    popad
    ret

; print 32-bit number in hex: EAX = value, EDI = video memory address
print_hex32:
    pushad
    mov ecx, 8
.l: rol eax, 4
    mov edx, eax
    and edx, 0x0F
    mov dl, [hex_digits + edx]
    mov dh, 0x0E
    mov [edi], dl
    mov [edi+1], dh
    add edi, 2
    loop .l
    popad
    ret

; empty delay loop to slow down tasks
delay:
    push ecx
    mov ecx, DELAY
.s: loop .s
    pop ecx
    ret

io_wait:
    out 0x80, al
    ret

; remap PIC: IRQ0-7 -> vectors 0x20-0x27, IRQ8-15 -> 0x28-0x2F
pic_remap:
    pushad
    mov al, 0x11
    out 0x20, al
    call io_wait
    out 0xA0, al
    call io_wait
    mov al, 0x20
    out 0x21, al
    call io_wait
    mov al, 0x28
    out 0xA1, al
    call io_wait
    mov al, 0x04
    out 0x21, al
    call io_wait
    mov al, 0x02
    out 0xA1, al
    call io_wait
    mov al, 0x01
    out 0x21, al
    call io_wait
    out 0xA1, al
    call io_wait
    popad
    ret

; configure PIT channel 0 for ~100 Hz
pit_init:
    pushad
    mov al, 0x36
    out 0x43, al
    mov ax, PIT_DIVISOR
    out 0x40, al
    mov al, ah
    out 0x40, al
    popad
    ret

; fill one IDT gate: EDI = gate address, EAX = handler address
set_gate:
    mov [edi], ax
    mov word [edi+2], KERNEL_CS
    mov byte [edi+4], 0
    mov byte [edi+5], 0x8E          ; 32-bit interrupt gate, DPL=0
    shr eax, 16
    mov [edi+6], ax
    ret

idt_init:
    pushad
    mov edi, IDT
    mov ecx, 32                     ; vectors 0..31 = CPU exceptions
.e: mov eax, exc_handler
    call set_gate
    add edi, 8
    loop .e
    mov edi, IDT + 32*8             ; vector 0x20 = IRQ0 (timer)
    mov eax, timer_isr
    call set_gate
    lidt [IDT_descriptor]           ; load IDT register
    popad
    ret

; exception stub: print message and halt
exc_handler:
    cli
    mov esi, strExc
    mov edi, VGA_MEM + (22*COLS)*2
    call print_str
.h: hlt
    jmp .h

; ============================================================
; TIMER ISR = SCHEDULER (round-robin)
; called 100 times per second, switches tasks in order A->B->C->A
; ============================================================
timer_isr:
    pushad
    mov al, 0x20                    ; send EOI to PIC
    out 0x20, al

    inc dword [switch_count]
    mov eax, [switch_count]
    mov edi, VGA_MEM + (3*COLS+18)*2
    call print_hex32

    ; spinner in top-right corner (shows system is alive)
    movzx eax, byte [spin_idx]
    mov al, [spin_tab + eax]
    mov bh, 0x0F
    mov dl, 79
    mov dh, 0
    call putc_xy
    inc byte [spin_idx]
    and byte [spin_idx], 3

    ; pick next task: 0 -> 1 -> 2 -> 0 ...
    mov esi, [current]
    inc esi
    cmp esi, TASKS
    jb .ok
    xor esi, esi
.ok:
    mov [current], esi

    ; display which task is about to run
    mov eax, esi
    add al, 'A'
    mov bh, 0x0E
    mov dl, 43
    mov dh, 3
    call putc_xy

    ; HARDWARE TASK SWITCH:
    ; far jump to TSS selector of the next task.
    ; CPU saves current task registers into its TSS
    ; and loads next task registers from its TSS.
    movzx eax, word [task_sel + esi*2]
    mov [switch_ptr + 4], ax
    jmp far [switch_ptr]

    ; we get here only when scheduler switches back to this task
    popad
    iretd

; ============================================================
; TASKS (infinite loops)
; ============================================================

; task A: letter runs left-to-right on row 5
task_a:
    xor esi, esi
.loop:
    mov edx, esi
    mov dh, 5
    mov al, 'A'
    mov bh, 0x0A
    call putc_xy
    inc esi
    cmp esi, COLS
    jb .d
    xor esi, esi
    mov dh, 5
    call clear_row
.d: call delay
    jmp .loop

; task B: letter runs right-to-left on row 7
task_b:
    mov esi, COLS-1
.loop:
    mov edx, esi
    mov dh, 7
    mov al, 'B'
    mov bh, 0x0C
    call putc_xy
    dec esi
    jns .d
    mov esi, COLS-1
    mov dh, 7
    call clear_row
.d: call delay
    jmp .loop

; task C: hex counter on row 9
task_c:
    mov esi, strC
    mov edi, VGA_MEM + (9*COLS)*2
    call print_str
    xor ebp, ebp
.loop:
    mov eax, ebp
    mov edi, VGA_MEM + (9*COLS+20)*2
    call print_hex32
    inc ebp
    call delay
    jmp .loop

; ============================================================
; DATA
; ============================================================
align 4
current      dd -1
switch_count dd 0
switch_ptr   dd 0                   ; far jump structure: offset + selector
             dw 0
task_sel     dw SEL_TSS_A, SEL_TSS_B, SEL_TSS_C
spin_idx     db 0
spin_tab     db '|', '/', '-', 0x5C
hex_digits   db '0123456789ABCDEF'

banner  db 'Protected mode multitasking: hardware task switch via TSS', 0
banner2 db 'Tasks A (row 5), B (row 7), C (row 9). Switching on IRQ0 (PIT 100 Hz)', 0
strSw   db 'Context switches: ', 0
strRun  db 'Now running: ', 0
strC    db 'Task C counter: ', 0
strExc  db 'CPU EXCEPTION - system halted', 0

; ============================================================
; GDT
; ============================================================
align 8
gdt_start:
    dq 0x0000000000000000           ; 0x00: null descriptor (required)
    dq 0x00CF9A000000FFFF           ; 0x08: code segment, 4 GB
    dq 0x00CF92000000FFFF           ; 0x10: data segment, 4 GB
gdt_tss_main: dq 0                  ; 0x18: TSS descriptor (filled at runtime)
gdt_tss_a:    dq 0                  ; 0x20
gdt_tss_b:    dq 0                  ; 0x28
gdt_tss_c:    dq 0                  ; 0x30
gdt_end:

gdt_desc:
    dw gdt_end - gdt_start - 1
    dd gdt_start

; ============================================================
; IDT
; ============================================================
align 8
IDT:  times 256*8 db 0
IDT_end:
IDT_descriptor:
    dw IDT_end - IDT - 1
    dd IDT

; ============================================================
; TSS structures (104 bytes each, stores full task context)
; %1 = entry point (EIP), %2 = stack top (ESP)
; ============================================================
%macro TSS_DEF 2
    dd 0                            ; 00: LINK
    dd 0, 0                         ; 04: ESP0, SS0
    dd 0, 0                         ; 0C: ESP1, SS1
    dd 0, 0                         ; 14: ESP2, SS2
    dd 0                            ; 1C: CR3
    dd %1                           ; 20: EIP (task entry point)
    dd 0x202                        ; 24: EFLAGS (IF=1, interrupts enabled)
    dd 0, 0, 0, 0                   ; 28: EAX, ECX, EDX, EBX
    dd %2                           ; 38: ESP (task stack)
    dd 0, 0, 0                      ; 3C: EBP, ESI, EDI
    dd KERNEL_DS                    ; 48: ES
    dd KERNEL_CS                    ; 4C: CS
    dd KERNEL_DS                    ; 50: SS
    dd KERNEL_DS                    ; 54: DS
    dd KERNEL_DS                    ; 58: FS
    dd KERNEL_DS                    ; 5C: GS
    dd 0                            ; 60: LDTR
    dw 0                            ; 64: debug flag T
    dw 104                          ; 66: I/O map base
%endmacro

align 16
tss_main: times 104 db 0            ; main task TSS (kernel state saved here)
tss_a:    TSS_DEF task_a, task_a_stack_top
tss_b:    TSS_DEF task_b, task_b_stack_top
tss_c:    TSS_DEF task_c, task_c_stack_top

; ============================================================
; STACKS (each task has its own stack)
; ============================================================
align 16
kernel_stack:  times 2048 db 0
kernel_stack_top:
align 16
task_a_stack:  times 2048 db 0
task_a_stack_top:
align 16
task_b_stack:  times 2048 db 0
task_b_stack_top:
align 16
task_c_stack:  times 2048 db 0
task_c_stack_top:

; pad file to KERNEL_SECTORS * 512 bytes
times KERNEL_SECTORS*512 - ($ - $$) db 0