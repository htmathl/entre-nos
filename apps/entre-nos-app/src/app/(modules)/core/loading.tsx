'use client' // Necessário se estiver no App Router

import { useState, useEffect } from 'react'

export default function CoreLoading() {
    const [visible, setVisible] = useState(false)

    useEffect(() => {
        // Define o timer para mudar o estado após 1000ms (1 segundo)
        const timer = setTimeout(() => {
            setVisible(true)
        }, 2000)

        // Limpa o timer caso o componente seja desmontado antes de 1 segundo
        return () => clearTimeout(timer)
    }, [])

    // Enquanto não der 1 segundo, não mostra nada (ou mostra outro placeholder)
    if (!visible) {
        return null
    }

    // Após 1 segundo, mostra o conteúdo
    return <div>...</div>
}